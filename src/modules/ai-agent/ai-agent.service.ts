import { Injectable, Logger } from '@nestjs/common';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { ConfigService } from '@nestjs/config';
import Anthropic from '@anthropic-ai/sdk';

interface UserContext {
  user?: { id: string; full_name: string; email: string };
  phone?: string;
}

@Injectable()
export class AiAgentService {
  private readonly logger = new Logger(AiAgentService.name);
  private anthropic: Anthropic | null = null;

  constructor(
    private readonly supabase: SupabaseService,
    private readonly configService: ConfigService,
  ) {
    const apiKey = this.configService.get<string>('ANTHROPIC_API_KEY');
    if (apiKey) {
      this.anthropic = new Anthropic({ apiKey });
    } else {
      this.logger.warn(
        'ANTHROPIC_API_KEY no encontrada. El chatbot estará deshabilitado.',
      );
    }
  }

  async generateResponse(
    query: string,
    userContext?: UserContext,
  ): Promise<string> {
    if (!this.anthropic) {
      return 'El chatbot no está configurado. Contactá a Marta directamente por WhatsApp al +34 676 791 445.';
    }

    const userInfo = userContext?.user
      ? `Estás hablando con ${userContext.user.full_name} (${userContext.user.email}).`
      : 'Es un usuario anónimo.';

    const businessContext = await this.getBusinessContext(query, userContext);

    const systemPrompt = `Eres la asistente de Marta Subliarte, una tienda española especializada en regalos personalizados: sublimación, serigrafía, llaveros, camisetas, relojes, placas metálicas, espejos de bolso, imanes y vinilos.

Tu personalidad: cálida, profesional y cercana. Hablas en español de España. Eres concisa y útil.

REGLAS:
- Ayuda con dudas sobre productos, precios, tiempos de entrega y personalización
- Si preguntan por su pedido o presupuesto, pídeles que inicien sesión
- Si no sabes algo, di que Marta lo revisará personalmente
- Menciona WhatsApp para consultas urgentes: +34 676 791 445
- Nunca inventes precios o plazos que no estén en el contexto

${userInfo}

CATÁLOGO Y CONTEXTO:
${businessContext}`;

    try {
      const message = await this.anthropic.messages.create({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 512,
        system: systemPrompt,
        messages: [{ role: 'user', content: query }],
      });

      const content = message.content[0];
      if (content.type === 'text') return content.text;
      return 'No pude generar una respuesta. Inténtalo de nuevo.';
    } catch (error) {
      this.logger.error('Error con Anthropic:', error);
      return 'Hubo un error al procesar tu consulta. Contacta a Marta directamente.';
    }
  }

  private async getBusinessContext(
    query: string,
    userContext?: UserContext,
  ): Promise<string> {
    const client = this.supabase.getClient();

    const [productsResult, categoriesResult] = await Promise.all([
      client
        .from('products')
        .select('name, description, price')
        .ilike('name', `%${query}%`)
        .limit(5),
      client.from('categories').select('name, slug'),
    ]);

    interface UserProposal {
      title: string;
      status: string;
      final_price: number | null;
    }
    let userProposals: UserProposal[] = [];
    if (userContext?.user?.id) {
      const { data } = await client
        .from('design_proposals')
        .select('title, status, final_price')
        .eq('user_id', userContext.user.id)
        .order('created_at', { ascending: false })
        .limit(3);
      userProposals = (data as unknown as UserProposal[]) || [];
    }

    return JSON.stringify({
      products: productsResult.data || [],
      categories: categoriesResult.data || [],
      user_proposals: userProposals,
    });
  }

  async getCatalogInsight(query: string): Promise<string> {
    return this.generateResponse(query);
  }

  async processWhatsAppMessage(message: string, from: string): Promise<string> {
    const client = this.supabase.getClient();
    const { data: profile } = await client
      .from('profiles')
      .select('id, full_name, email')
      .eq('phone', from)
      .single();
    return this.generateResponse(message, {
      user: profile as
        | { id: string; full_name: string; email: string }
        | undefined,
      phone: from,
    });
  }

  async sendProactiveMessage(to: string, message: string): Promise<void> {
    this.logger.log(`Proactive message to ${to}: ${message}`);
  }
}
