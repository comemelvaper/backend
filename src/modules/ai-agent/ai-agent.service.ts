import { Injectable, Logger } from '@nestjs/common';
import { SupabaseService } from '../../common/supabase/supabase.service';

@Injectable()
export class AiAgentService {
  private readonly logger = new Logger(AiAgentService.name);

  constructor(private readonly supabase: SupabaseService) {}

  /**
   * Resuelve dudas sobre el catálogo de productos.
   */
  async getCatalogInsight(query: string): Promise<string> {
    const client = this.supabase.getClient();
    // Aquí implementaremos la lógica de búsqueda semántica o filtrado proactivo
    const { data } = await client
      .from('products')
      .select('name, description, price')
      .ilike('name', `%${query}%`)
      .limit(3);

    if (!data || data.length === 0) {
      return 'No encontré productos específicos, pero Marta puede diseñarlo a tu medida.';
    }

    const products = data
      .map((p) => `${p.name} (${p.price} EUR): ${p.description}`)
      .join('\n');
    return `Tenemos estas opciones para ti:\n${products}`;
  }

  /**
   * Lógica para el chatbot de WhatsApp.
   */
  async processWhatsAppMessage(message: string, from: string): Promise<void> {
    this.logger.log(`Recibido mensaje de WhatsApp de ${from}: ${message}`);
    // Integración con Meta API / Twilio
  }
}
