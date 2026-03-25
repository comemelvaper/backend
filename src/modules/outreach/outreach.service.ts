import {
  Injectable,
  Logger,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { Subject } from 'rxjs';
import Anthropic from '@anthropic-ai/sdk';
import { Resend } from 'resend';
import { ConfigService } from '@nestjs/config';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { ImportCompaniesDto, LaunchCampaignDto } from './dto/outreach.dto';

export interface OutreachCompany {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  website: string | null;
  city: string | null;
  province: string | null;
  sector: string | null;
  description: string | null;
  status: string;
  notes: string | null;
  created_at: string;
}

export interface OutreachCampaign {
  id: string;
  name: string;
  subject: string;
  status: string;
  total_companies: number;
  sent_count: number;
  failed_count: number;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
}

export interface CampaignLogEvent {
  campaignId: string;
  level: 'info' | 'success' | 'error' | 'warning';
  message: string;
  companyName?: string;
  timestamp: string;
}

@Injectable()
export class OutreachService {
  private readonly logger = new Logger(OutreachService.name);
  private readonly anthropic: Anthropic;
  private readonly resend: Resend;
  private readonly logStreams = new Map<string, Subject<CampaignLogEvent>>();

  constructor(
    private readonly supabase: SupabaseService,
    private readonly config: ConfigService,
  ) {
    this.anthropic = new Anthropic({
      apiKey: this.config.get<string>('ANTHROPIC_API_KEY', ''),
    });
    this.resend = new Resend(this.config.get<string>('RESEND_API_KEY', ''));
  }

  // ─── Companies ───────────────────────────────────────────────────────────

  async getCompanies(): Promise<OutreachCompany[]> {
    const { data, error } = await this.supabase
      .getAdminClient()
      .from('outreach_companies')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) throw new InternalServerErrorException(error.message);
    return (data ?? []) as OutreachCompany[];
  }

  async importCompanies(
    dto: ImportCompaniesDto,
  ): Promise<{ imported: number }> {
    if (!dto.companies.length) return { imported: 0 };

    const { data, error } = await this.supabase
      .getAdminClient()
      .from('outreach_companies')
      .insert(dto.companies)
      .select('id');

    if (error) throw new InternalServerErrorException(error.message);
    return { imported: data?.length ?? 0 };
  }

  async deleteCompany(id: string): Promise<void> {
    const { error } = await this.supabase
      .getAdminClient()
      .from('outreach_companies')
      .delete()
      .eq('id', id);

    if (error) throw new InternalServerErrorException(error.message);
  }

  // ─── Campaigns ───────────────────────────────────────────────────────────

  async getCampaigns(): Promise<OutreachCampaign[]> {
    const { data, error } = await this.supabase
      .getAdminClient()
      .from('outreach_campaigns')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) throw new InternalServerErrorException(error.message);
    return (data ?? []) as OutreachCampaign[];
  }

  async getCampaignLogs(campaignId: string): Promise<CampaignLogEvent[]> {
    const { data, error } = await this.supabase
      .getAdminClient()
      .from('outreach_campaign_logs')
      .select('*, outreach_companies(name)')
      .eq('campaign_id', campaignId)
      .order('created_at', { ascending: true });

    if (error) throw new InternalServerErrorException(error.message);
    return (data ?? []).map(
      (
        row: Record<string, unknown> & {
          outreach_companies?: { name: string } | null;
        },
      ) => ({
        campaignId,
        level: row.level,
        message: row.message,
        companyName: row.outreach_companies?.name,
        timestamp: row.created_at,
      }),
    );
  }

  // ─── SSE stream ──────────────────────────────────────────────────────────

  getOrCreateStream(campaignId: string): Subject<CampaignLogEvent> {
    if (!this.logStreams.has(campaignId)) {
      this.logStreams.set(campaignId, new Subject<CampaignLogEvent>());
    }
    return this.logStreams.get(campaignId)!;
  }

  // ─── Campaign launch ─────────────────────────────────────────────────────

  async launchCampaign(dto: LaunchCampaignDto): Promise<OutreachCampaign> {
    // 1. Pick companies
    let query = this.supabase
      .getAdminClient()
      .from('outreach_companies')
      .select('*')
      .not('email', 'is', null)
      .eq('status', 'pending');

    if (dto.companyIds?.length) {
      query = query.in('id', dto.companyIds);
    }

    const { data: companies, error: cErr } = await query;
    if (cErr) throw new InternalServerErrorException(cErr.message);

    const targets = (companies ?? []) as OutreachCompany[];

    if (!targets.length) {
      throw new NotFoundException(
        'No hay empresas pendientes con email para contactar',
      );
    }

    // 2. Create campaign record
    const { data: campaign, error: campaignErr } = await this.supabase
      .getAdminClient()
      .from('outreach_campaigns')
      .insert({
        name: dto.name,
        subject: dto.subject,
        status: 'running',
        total_companies: targets.length,
        started_at: new Date().toISOString(),
      })
      .select()
      .single();

    if (campaignErr)
      throw new InternalServerErrorException(campaignErr.message);

    const result = campaign as OutreachCampaign;

    // 3. Run async — don't await, let it stream
    this.runCampaignAsync(result.id, dto.subject, targets).catch((err) =>
      this.logger.error(`Campaign ${result.id} crashed: ${err.message}`),
    );

    return result;
  }

  // ─── Async email loop ─────────────────────────────────────────────────────

  private async runCampaignAsync(
    campaignId: string,
    subject: string,
    companies: OutreachCompany[],
  ): Promise<void> {
    const stream = this.getOrCreateStream(campaignId);
    let sent = 0;
    let failed = 0;

    const emit = async (
      level: CampaignLogEvent['level'],
      message: string,
      company?: OutreachCompany,
    ): Promise<void> => {
      const event: CampaignLogEvent = {
        campaignId,
        level,
        message,
        companyName: company?.name,
        timestamp: new Date().toISOString(),
      };
      stream.next(event);

      await this.supabase
        .getAdminClient()
        .from('outreach_campaign_logs')
        .insert({
          campaign_id: campaignId,
          company_id: company?.id ?? null,
          level,
          message,
        });
    };

    await emit(
      'info',
      `Campaña iniciada. ${companies.length} empresas en la lista.`,
    );

    for (const company of companies) {
      try {
        await emit('info', `Generando email personalizado...`, company);

        const emailBody = await this.generatePersonalizedEmail(company);

        await emit('info', `Enviando email a ${company.email}...`, company);

        const { error: sendError } = await this.resend.emails.send({
          from: 'Marta Subliarte <martasubliarte@martasubliarte.com>',
          to: [company.email!],
          subject,
          html: emailBody,
        });

        if (sendError) throw new Error(sendError.message);

        await this.supabase
          .getAdminClient()
          .from('outreach_companies')
          .update({ status: 'sent' })
          .eq('id', company.id);

        sent++;
        await emit('success', `Email enviado correctamente`, company);

        // Polite delay between sends
        await new Promise((r) => setTimeout(r, 1500));
      } catch (err: unknown) {
        failed++;
        const message =
          err instanceof Error ? err.message : 'Error desconocido';
        await emit('error', `Error al enviar: ${message}`, company);
      }
    }

    // Finalize campaign
    await this.supabase
      .getAdminClient()
      .from('outreach_campaigns')
      .update({
        status: failed === companies.length ? 'failed' : 'completed',
        sent_count: sent,
        failed_count: failed,
        completed_at: new Date().toISOString(),
      })
      .eq('id', campaignId);

    await emit(
      'info',
      `Campaña completada. ✅ ${sent} enviados, ❌ ${failed} fallidos.`,
    );

    stream.complete();
    this.logStreams.delete(campaignId);
  }

  // ─── AI email generation ──────────────────────────────────────────────────

  private async generatePersonalizedEmail(
    company: OutreachCompany,
  ): Promise<string> {
    const prompt = `Eres la asistente de Marta, una artesana española que hace productos personalizados a mano con técnicas de sublimación y serigrafía. Marta es una persona humilde, trabajadora y con mucho encanto personal.

Escribe un email de presentación y colaboración BREVE (máx 150 palabras en el cuerpo) para esta empresa:
- Nombre: ${company.name}
- Sector: ${company.sector ?? 'merchandising/regalos personalizados'}
- Ciudad: ${company.city ?? 'España'}
- Descripción: ${company.description ?? 'empresa del sector'}

Reglas ESTRICTAS:
1. Tono cálido, humano, no comercial. Como si escribiera una persona real, no un robot.
2. Mencionar el nombre de la empresa (${company.name}) de forma natural.
3. Explicar brevemente qué hace Marta Subliarte: productos artesanales personalizados (tazas, camisetas, llaveros, fundas...) con sublimación y serigrafía hechos a mano con encanto.
4. Mencionar que ofrecemos GRANDES DESCUENTOS a empresas colaboradoras.
5. Invitar a una conversación sin presionar. No usar frases tipo "no dude en contactarnos".
6. NO usar listas con viñetas. Párrafos cortos y naturales.
7. Firmar como "Marta, de Marta Subliarte" con el email martasubliarte@martasubliarte.com

Devuelve SOLO el HTML del email (body), sin explicaciones. Usa estilos inline simples y limpios.`;

    const message = await this.anthropic.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 1024,
      messages: [{ role: 'user', content: prompt }],
    });

    const content = message.content[0];
    if (content.type !== 'text') {
      throw new Error('AI returned unexpected content type');
    }

    return content.text;
  }
}
