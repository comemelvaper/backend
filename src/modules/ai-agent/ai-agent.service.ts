import { Injectable, Logger } from '@nestjs/common';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { ConfigService } from '@nestjs/config';
import OpenAI from 'openai';

interface UserContext {
  user?: { id: string; full_name: string; email: string };
  phone?: string;
}

@Injectable()
export class AiAgentService {
  private readonly logger = new Logger(AiAgentService.name);
  private openai: OpenAI;

  constructor(
    private readonly supabase: SupabaseService,
    private readonly configService: ConfigService,
  ) {
    const apiKey = this.configService.get<string>('OPENAI_API_KEY');
    if (apiKey) {
      this.openai = new OpenAI({ apiKey });
    } else {
      this.logger.warn(
        'OPENAI_API_KEY no encontrada. El servicio de IA estará deshabilitado.',
      );
    }
  }

  /**
   * Genera una respuesta inteligente basada en el contexto del negocio.
   */
  async generateResponse(
    query: string,
    userContext?: UserContext,
  ): Promise<string> {
    if (!this.openai) {
      return 'Perdoná, loco, el servicio de IA no está configurado. Contactá a Marta directo.';
    }
    const userInfo = userContext?.user
      ? `Estás hablando con ${userContext.user.full_name} (${userContext.user.email}). Sus presupuestos recientes están en el contexto.`
      : 'Es un usuario anónimo o no identificado.';
    const systemPrompt = `
Eres la IA de Marta Subliarte, una asistente experta en diseño y personalización.
Tu tono es el de un Senior Architect (15+ años de experiencia), apasionado, directo y paternalista.
Hablás en rioplatense cálido ("dale", "loco", "hermano", "che").
Tu objetivo es ayudar a los clientes con dudas sobre el catálogo, sus presupuestos y pedidos.

REGLAS:
1. Si te preguntan por productos, usá la información del catálogo que te proveeré.
2. Si un usuario pregunta por su presupuesto o pedido, pedile el ID o decile que inicie sesión.
3. Sé concisa pero con mucha personalidad.
4. Si no sabés algo, decí que Marta (la jefa) lo verá personalmente.

${userInfo}

CONTEXTO DEL NEGOCIO:
Marta diseña productos a medida, desde libretas hasta branding completo.
El catálogo tiene categorías dinámicas como "Papelería", "Branding", "Eventos".
`;

    // Obtener datos relevantes de la DB para alimentar el contexto
    const businessContext = await this.getBusinessContext(query, userContext);

    try {
      const response = await this.openai.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [
          { role: 'system', content: systemPrompt },
          {
            role: 'system',
            content: `CONTEXTO ACTUAL DE LA DB:\n${businessContext}`,
          },
          { role: 'user', content: query },
        ],
        temperature: 0.7,
      });

      return (
        response.choices[0].message.content ||
        'Che, se me complicó la respuesta. Probá de nuevo.'
      );
    } catch (error) {
      this.logger.error('Error con OpenAI:', error);
      return 'Perdoná, loco, el servicio de IA está descansando un poco. Contactá a Marta directo.';
    }
  }

  private async getBusinessContext(
    query: string,
    userContext?: UserContext,
  ): Promise<string> {
    const client = this.supabase.getClient();

    // 1. Buscar productos relacionados
    const { data: products } = await client
      .from('products')
      .select('name, description, price, category')
      .ilike('name', `%${query}%`)
      .limit(5);

    // 2. Obtener categorías disponibles
    const { data: categories } = await client
      .from('categories')
      .select('name, slug');

    // 3. Info de la empresa
    const { data: config } = await client
      .from('company_config')
      .select('*')
      .single();

    // 4. Si hay usuario, buscar sus presupuestos recientes
    interface UserProposal {
      title: string;
      status: string;
      created_at: string;
      final_price: number | null;
    }
    let userProposals: UserProposal[] = [];
    if (userContext?.user?.id) {
      const { data } = await client
        .from('design_proposals')
        .select('title, status, created_at, final_price')
        .eq('user_id', userContext.user.id)
        .order('created_at', { ascending: false })
        .limit(3);
      userProposals = (data as unknown as UserProposal[]) || [];
    }

    return JSON.stringify({
      products: products || [],
      categories: categories || [],
      company: config || {},
      user_proposals: userProposals,
    });
  }

  /**
   * Envía un mensaje proactivo vía WhatsApp.
   */
  async sendProactiveMessage(to: string, message: string): Promise<void> {
    this.logger.log(`Enviando mensaje proactivo a ${to}: ${message}`);

    const whatsappToken = this.configService.get<string>('WHATSAPP_API_TOKEN');
    const phoneNumberId = this.configService.get<string>(
      'WHATSAPP_PHONE_NUMBER_ID',
    );

    if (!whatsappToken || !phoneNumberId) {
      this.logger.warn(
        'WhatsApp API not configured, skipping proactive message',
      );
      return;
    }

    try {
      // Ejemplo usando Meta API directamente
      await fetch(
        `https://graph.facebook.com/v17.0/${phoneNumberId}/messages`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${whatsappToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to,
            type: 'text',
            text: { body: message },
          }),
        },
      );
    } catch (error) {
      this.logger.error('Error enviando mensaje a WhatsApp:', error);
    }
  }

  /**
   * Resuelve dudas sobre el catálogo de productos (Legacy/Directo).
   */
  async getCatalogInsight(query: string): Promise<string> {
    return this.generateResponse(query);
  }

  /**
   * Lógica para el chatbot de WhatsApp.
   */
  async processWhatsAppMessage(message: string, from: string): Promise<string> {
    this.logger.log(`Recibido mensaje de WhatsApp de ${from}: ${message}`);

    // Aquí podríamos buscar al usuario por teléfono en 'profiles'
    const client = this.supabase.getClient();
    const { data: profile } = await client
      .from('profiles')
      .select('*')
      .eq('phone', from)
      .single();

    const response = await this.generateResponse(message, {
      user: profile,
      phone: from,
    });

    // TODO: Enviar mensaje de vuelta vía Meta API / Twilio
    return response;
  }
}
