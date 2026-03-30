import {
  Injectable,
  Logger,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Subject } from 'rxjs';
import Anthropic from '@anthropic-ai/sdk';
import { Resend } from 'resend';
import { ConfigService } from '@nestjs/config';
import { SupabaseService } from '../../common/supabase/supabase.service';
import type { PaginatedResponse } from '../../common/dto/pagination.dto';
import { ImportCompaniesDto, LaunchCampaignDto } from './dto/outreach.dto';
import type { OutreachFilterDto } from './dto/outreach-filter.dto';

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

  async getCompanies(
    filter: OutreachFilterDto = {},
  ): Promise<PaginatedResponse<OutreachCompany>> {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 20;
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    let query = this.supabase
      .getAdminClient()
      .from('outreach_companies')
      .select(
        'id, name, email, phone, website, city, province, sector, description, status, notes, created_at',
        { count: 'exact' },
      );

    if (filter.status) {
      query = query.eq('status', filter.status);
    }

    if (filter.search) {
      query = query.or(
        `name.ilike.%${filter.search}%,email.ilike.%${filter.search}%,sector.ilike.%${filter.search}%`,
      );
    }

    const { data, error, count } = await query
      .order(filter.sortBy ?? 'created_at', {
        ascending: filter.sortOrder === 'asc',
      })
      .range(from, to);

    if (error) throw new InternalServerErrorException(error.message);

    const total = count ?? 0;
    return {
      data: (data ?? []) as OutreachCompany[],
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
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

  async getCampaigns(
    filter: OutreachFilterDto = {},
  ): Promise<PaginatedResponse<OutreachCampaign>> {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 20;
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    const { data, error, count } = await this.supabase
      .getAdminClient()
      .from('outreach_campaigns')
      .select(
        'id, name, subject, status, total_companies, sent_count, failed_count, started_at, completed_at, created_at',
        { count: 'exact' },
      )
      .order(filter.sortBy ?? 'created_at', {
        ascending: filter.sortOrder === 'asc',
      })
      .range(from, to);

    if (error) throw new InternalServerErrorException(error.message);

    const total = count ?? 0;
    return {
      data: (data ?? []) as OutreachCampaign[],
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async getCampaignLogs(campaignId: string): Promise<CampaignLogEvent[]> {
    const { data, error } = await this.supabase
      .getAdminClient()
      .from('outreach_campaign_logs')
      .select(
        'id, campaign_id, company_id, level, message, created_at, outreach_companies(name)',
      )
      .eq('campaign_id', campaignId)
      .order('created_at', { ascending: true });

    if (error) throw new InternalServerErrorException(error.message);

    interface CampaignLogRow {
      id: string;
      campaign_id: string;
      company_id: string | null;
      level: string;
      message: string;
      created_at: string;
      outreach_companies: { name: string }[] | { name: string } | null;
    }

    return ((data ?? []) as unknown as CampaignLogRow[]).map((row) => ({
      campaignId,
      level: row.level as CampaignLogEvent['level'],
      message: row.message,
      companyName: Array.isArray(row.outreach_companies)
        ? row.outreach_companies[0]?.name
        : row.outreach_companies?.name,
      timestamp: row.created_at,
    }));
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
      .select(
        'id, name, email, phone, website, city, province, sector, description, status, notes, created_at',
      )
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
      .select(
        'id, name, subject, status, total_companies, sent_count, failed_count, started_at, completed_at, created_at',
      )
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

  // ─── Daily scraping cron ──────────────────────────────────────────────────

  private readonly SCRAPE_QUERIES = [
    // Original 8
    'empresa serigrafía textil personalización España email contacto',
    'empresa sublimación textil personalización España proveedor',
    'regalos corporativos personalizados España empresa contacto',
    'empresa bordado textil personalización uniforme España',
    'merchandising personalizado empresa España contacto email',
    'impresión textil digital empresa España presupuesto',
    'personalización camisetas tazas empresa España contacto',
    'impresión regalos publicitarios España email directorio',
    // New 8
    'tienda regalos personalizados online España contacto proveedor',
    'empresa impresión digital textil Barcelona Madrid Valencia',
    'personalización camisetas corporativas empresa España proveedor',
    'taller serigrafía bordado personalización uniforme laboral España',
    'agencia merchandising regalos empresa España email',
    'imprenta digital camisetas tazas bolsas España contacto',
    'empresa fabricación regalos promocionales España directorio',
    'sublimación digital tazas camisetas empresa proveedor España contacto',
  ];

  @Cron('0 3 * * *')
  async dailyScrape(): Promise<void> {
    const braveKey = this.config.get<string>('BRAVE_SEARCH_API_KEY', '');
    if (!braveKey) {
      this.logger.warn('BRAVE_SEARCH_API_KEY not set — skipping daily scrape');
      return;
    }

    const start = new Date(new Date().getFullYear(), 0, 0);
    const dayOfYear = Math.floor((Date.now() - start.getTime()) / 86400000);
    const idx = (dayOfYear * 2) % this.SCRAPE_QUERIES.length;
    const todayQueries = [
      this.SCRAPE_QUERIES[idx],
      this.SCRAPE_QUERIES[(idx + 1) % this.SCRAPE_QUERIES.length],
    ];

    this.logger.log(`Daily scrape — queries: ${todayQueries.join(' | ')}`);
    let totalNew = 0;

    for (const query of todayQueries) {
      try {
        const added = await this.scrapeQuery(query, braveKey);
        totalNew += added;
      } catch (err: unknown) {
        this.logger.error(
          `Scrape query failed: ${err instanceof Error ? err.message : 'unknown'}`,
        );
      }
    }

    this.logger.log(`Daily scrape complete — ${totalNew} new companies added`);
  }

  private async scrapeQuery(query: string, braveKey: string): Promise<number> {
    const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=5&country=ES&search_lang=es`;
    const res = await fetch(url, {
      headers: { 'X-Subscription-Token': braveKey, Accept: 'application/json' },
    });

    if (!res.ok) {
      this.logger.warn(`Brave API error ${res.status} for query: ${query}`);
      return 0;
    }

    const json = (await res.json()) as {
      web?: { results?: { url: string; title: string; description: string }[] };
    };
    const results = json.web?.results ?? [];

    let added = 0;
    for (const result of results) {
      try {
        const company = await this.extractCompanyFromUrl(
          result.url,
          result.title,
          result.description,
        );
        if (!company) continue;

        const isDuplicate = await this.isDuplicateCompany(
          company.name,
          company.email,
        );
        if (isDuplicate) continue;

        await this.supabase
          .getAdminClient()
          .from('outreach_companies')
          .insert({ ...company, status: 'pending' });

        added++;
        this.logger.log(
          `Scraped new company: ${company.name} (${company.email ?? 'no email'})`,
        );
      } catch {
        // silently skip failed individual extractions
      }
    }

    return added;
  }

  private async extractCompanyFromUrl(
    url: string,
    title: string,
    snippet: string,
  ): Promise<Omit<
    OutreachCompany,
    'id' | 'status' | 'notes' | 'created_at'
  > | null> {
    let pageContent = '';
    try {
      const pageRes = await fetch(url, {
        signal: AbortSignal.timeout(8000),
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; bot)' },
      });
      if (pageRes.ok) {
        const html = await pageRes.text();
        // Extract only visible text to keep context window small
        pageContent = html
          .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
          .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
          .replace(/<[^>]+>/g, ' ')
          .replace(/\s+/g, ' ')
          .slice(0, 3000);
      }
    } catch {
      pageContent = `${title}. ${snippet}`;
    }

    const prompt = `Eres un extractor de datos de empresas españolas del sector de personalización textil y regalos.

Analiza el siguiente contenido de la web "${url}" y extrae los datos de contacto de la empresa.

Título: ${title}
Snippet: ${snippet}
Contenido: ${pageContent}

Devuelve EXACTAMENTE este JSON (sin markdown, sin explicaciones):
{
  "name": "nombre oficial de la empresa",
  "email": "email de contacto o null",
  "phone": "teléfono con prefijo +34 o null",
  "website": "${url}",
  "city": "ciudad o null",
  "province": "provincia o null",
  "sector": "sector en 2-4 palabras (ej: serigrafía textil) o null",
  "description": "descripción breve en 1 frase o null"
}

REGLAS:
- Si no hay email claro, devuelve null para email (no inventes emails)
- Si el contenido no corresponde a una empresa española de personalización textil/regalos, devuelve null (sin JSON)
- Solo empresas B2B o B2C del sector`;

    const message = await this.anthropic.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 300,
      messages: [{ role: 'user', content: prompt }],
    });

    const text = message.content[0];
    if (text.type !== 'text' || text.text.trim() === 'null') return null;

    try {
      const jsonStr = text.text.match(/\{[\s\S]+\}/)?.[0];
      if (!jsonStr) return null;
      return JSON.parse(jsonStr) as Omit<
        OutreachCompany,
        'id' | 'status' | 'notes' | 'created_at'
      >;
    } catch {
      return null;
    }
  }

  private async isDuplicateCompany(
    name: string,
    email: string | null,
  ): Promise<boolean> {
    const admin = this.supabase.getAdminClient();

    if (email) {
      const { data } = await admin
        .from('outreach_companies')
        .select('id')
        .eq('email', email)
        .limit(1);
      if (data?.length) return true;
    }

    const { data } = await admin
      .from('outreach_companies')
      .select('id')
      .ilike('name', name)
      .limit(1);
    return !!data?.length;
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
