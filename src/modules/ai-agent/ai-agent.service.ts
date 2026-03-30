import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Anthropic from '@anthropic-ai/sdk';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { NotificationsService } from '../notifications/notifications.service';
import type {
  DbProduct,
  DbCoupon,
  DbSpecialEvent,
} from '../../common/interfaces/database.interfaces';

// ---------- Interfaces ----------

interface ConversationMessage {
  role: 'user' | 'assistant';
  content: string;
}

interface ConversationSession {
  messages: ConversationMessage[];
  createdAt: number;
  lastActivity: number;
  notifiedAdmin: boolean;
}

interface UserContext {
  user?: { id: string; full_name: string; email: string };
  phone?: string;
}

interface ToolResult {
  type: 'tool_result';
  tool_use_id: string;
  content: string;
}

interface CategoryWithCount {
  name: string;
  slug: string;
  product_count: number;
}

interface OrderStatusResult {
  id: string;
  status: string;
  total_amount: number;
  tracking_number: string | null;
  created_at: string;
  items: Array<{
    product_name: string;
    quantity: number;
    unit_price: number;
  }>;
}

// ---------- Tool Definitions ----------

const CHATBOT_TOOLS: Anthropic.Tool[] = [
  {
    name: 'search_products',
    description:
      'Busca productos en el catálogo por nombre, descripción o categoría. Devuelve nombre, precio, categoría y enlace.',
    input_schema: {
      type: 'object' as const,
      properties: {
        query: {
          type: 'string',
          description: 'Texto de búsqueda (nombre, categoría o descripción)',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'get_categories',
    description:
      'Lista todas las categorías de productos disponibles con la cantidad de productos en cada una.',
    input_schema: {
      type: 'object' as const,
      properties: {},
    },
  },
  {
    name: 'get_order_status',
    description:
      'Consulta el estado de un pedido por su ID. Solo funciona si el usuario está autenticado.',
    input_schema: {
      type: 'object' as const,
      properties: {
        order_id: {
          type: 'string',
          description: 'El ID del pedido (UUID)',
        },
      },
      required: ['order_id'],
    },
  },
  {
    name: 'get_active_coupons',
    description:
      'Lista los descuentos y cupones activos actualmente disponibles para los clientes.',
    input_schema: {
      type: 'object' as const,
      properties: {},
    },
  },
  {
    name: 'get_special_events',
    description:
      'Lista los eventos especiales activos (bodas, bautizos, comuniones) con sus descuentos por cantidad.',
    input_schema: {
      type: 'object' as const,
      properties: {},
    },
  },
  {
    name: 'guide_budget_request',
    description:
      'Proporciona información sobre cómo solicitar un presupuesto personalizado. Usa esto cuando el cliente quiera un presupuesto o producto personalizado.',
    input_schema: {
      type: 'object' as const,
      properties: {
        product_type: {
          type: 'string',
          description:
            'Tipo de producto que quiere presupuestar (ej: tazas, camisetas, etc)',
        },
        quantity: {
          type: 'number',
          description: 'Cantidad aproximada que necesita',
        },
      },
    },
  },
];

// ---------- Constants ----------

const MAX_MESSAGES_PER_SESSION = 20;
const SESSION_TTL_MS = 30 * 60 * 1000; // 30 minutes
const CLEANUP_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes
const MAX_TOOL_ROUNDS = 5;

@Injectable()
export class AiAgentService {
  private readonly logger = new Logger(AiAgentService.name);
  private anthropic: Anthropic | null = null;
  private readonly sessions = new Map<string, ConversationSession>();

  constructor(
    private readonly configService: ConfigService,
    private readonly supabase: SupabaseService,
    private readonly notifications: NotificationsService,
  ) {
    const apiKey = this.configService.get<string>('ANTHROPIC_API_KEY');
    if (apiKey) {
      this.anthropic = new Anthropic({ apiKey });
    } else {
      this.logger.warn('ANTHROPIC_API_KEY not set — chatbot is disabled');
    }

    // Periodic cleanup of expired sessions
    setInterval(() => this.cleanupSessions(), CLEANUP_INTERVAL_MS);
  }

  // ---------- Public API ----------

  async chat(
    sessionId: string,
    query: string,
    userContext?: UserContext,
  ): Promise<{ answer: string; suggestions: string[] }> {
    if (!this.anthropic) {
      return {
        answer:
          'El chatbot no está configurado. Contacta a Marta directamente por WhatsApp al +34 676 791 445.',
        suggestions: [],
      };
    }

    const session = this.getOrCreateSession(sessionId);
    session.lastActivity = Date.now();

    // Notify admin on first user message in session
    if (!session.notifiedAdmin && session.messages.length === 0) {
      session.notifiedAdmin = true;
      this.notifyAdminNewChat(query, userContext).catch((err) =>
        this.logger.error(`Admin notification failed: ${err}`),
      );
    }

    // Add user message
    session.messages.push({ role: 'user', content: query });
    this.trimMessages(session);

    const systemPrompt = this.buildSystemPrompt(userContext);
    const anthropicMessages = session.messages.map((m) => ({
      role: m.role as 'user' | 'assistant',
      content: m.content,
    }));

    try {
      const assistantText = await this.runWithTools(
        systemPrompt,
        anthropicMessages,
        userContext,
      );

      session.messages.push({ role: 'assistant', content: assistantText });
      this.trimMessages(session);

      const suggestions = this.generateSuggestions(assistantText, query);
      return { answer: assistantText, suggestions };
    } catch (error) {
      this.logger.error('Anthropic error:', error);

      // Notify admin when bot can't answer
      this.notifications
        .sendAdminNotification(
          `El chatbot no pudo responder a: "${query}" — Error: ${error instanceof Error ? error.message : 'Unknown'}`,
        )
        .catch(() => {});

      const fallback =
        'Disculpa, hubo un error al procesar tu consulta. Puedes contactar a Marta directamente por WhatsApp: +34 676 791 445.';
      session.messages.push({ role: 'assistant', content: fallback });
      return { answer: fallback, suggestions: [] };
    }
  }

  clearSession(sessionId: string): void {
    this.sessions.delete(sessionId);
  }

  // ---------- Tool Execution Loop ----------

  private async runWithTools(
    systemPrompt: string,
    messages: Array<{ role: 'user' | 'assistant'; content: string }>,
    userContext?: UserContext,
  ): Promise<string> {
    let currentMessages: Anthropic.MessageParam[] = messages.map((m) => ({
      role: m.role,
      content: m.content,
    }));
    let rounds = 0;

    while (rounds < MAX_TOOL_ROUNDS) {
      rounds++;

      const response = await this.anthropic!.messages.create({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 1024,
        system: systemPrompt,
        tools: CHATBOT_TOOLS,
        messages: currentMessages,
      });

      // Check if we need to process tool calls
      if (response.stop_reason === 'tool_use') {
        const toolUseBlocks = response.content.filter(
          (block) => block.type === 'tool_use',
        );

        const toolResults: ToolResult[] = await Promise.all(
          toolUseBlocks.map(async (toolBlock) => {
            const tb = toolBlock as unknown as {
              id: string;
              name: string;
              input: Record<string, unknown>;
            };
            const result = await this.executeTool(
              tb.name,
              tb.input,
              userContext,
            );
            return {
              type: 'tool_result' as const,
              tool_use_id: tb.id,
              content: result,
            };
          }),
        );

        // Add assistant response with tool_use blocks and tool results
        currentMessages = [
          ...currentMessages,
          {
            role: 'assistant' as const,
            content:
              response.content as unknown as Anthropic.ContentBlockParam[],
          },
          {
            role: 'user' as const,
            content: toolResults as unknown as Anthropic.ToolResultBlockParam[],
          },
        ];
        continue;
      }

      // Extract text from response
      const textBlock = response.content.find(
        (block): block is Anthropic.TextBlock => block.type === 'text',
      );
      return (
        textBlock?.text ?? 'No pude generar una respuesta. Intentalo de nuevo.'
      );
    }

    return 'Disculpa, la consulta fue demasiado compleja. Contacta a Marta por WhatsApp: +34 676 791 445.';
  }

  // ---------- Tool Handlers ----------

  private async executeTool(
    name: string,
    input: Record<string, unknown>,
    userContext?: UserContext,
  ): Promise<string> {
    try {
      switch (name) {
        case 'search_products':
          return await this.toolSearchProducts(input['query'] as string);
        case 'get_categories':
          return await this.toolGetCategories();
        case 'get_order_status':
          return await this.toolGetOrderStatus(
            input['order_id'] as string,
            userContext,
          );
        case 'get_active_coupons':
          return await this.toolGetActiveCoupons();
        case 'get_special_events':
          return await this.toolGetSpecialEvents();
        case 'guide_budget_request':
          return this.toolGuideBudgetRequest(
            input['product_type'] as string | undefined,
            input['quantity'] as number | undefined,
          );
        default:
          return JSON.stringify({ error: `Tool desconocida: ${name}` });
      }
    } catch (error) {
      this.logger.error(`Tool ${name} failed:`, error);
      return JSON.stringify({
        error: `Error al ejecutar ${name}: ${error instanceof Error ? error.message : 'Unknown'}`,
      });
    }
  }

  private async toolSearchProducts(query: string): Promise<string> {
    const client = this.supabase.getAdminClient();
    const { data, error } = await client
      .from('products')
      .select('name, slug, description, price, category, images')
      .or(
        `name.ilike.%${query}%,description.ilike.%${query}%,category.ilike.%${query}%`,
      )
      .limit(8);

    if (error) return JSON.stringify({ error: error.message });

    const products = (data as DbProduct[]).map((p) => ({
      name: p.name,
      price: `${p.price.toFixed(2)} EUR`,
      category: p.category,
      url: `/producto/${p.slug}`,
      image: p.images?.[0] ?? null,
      description: p.description?.substring(0, 100),
    }));

    return JSON.stringify({
      found: products.length,
      products,
      note:
        products.length === 0
          ? 'No se encontraron productos con esa búsqueda.'
          : undefined,
    });
  }

  private async toolGetCategories(): Promise<string> {
    const client = this.supabase.getAdminClient();

    const { data: categories, error } = await client
      .from('categories')
      .select('name, slug')
      .order('name', { ascending: true });

    if (error) return JSON.stringify({ error: error.message });

    // Get product counts per category
    const { data: products } = await client.from('products').select('category');

    const countMap = new Map<string, number>();
    if (products) {
      for (const p of products as Array<{ category: string }>) {
        countMap.set(p.category, (countMap.get(p.category) ?? 0) + 1);
      }
    }

    const result: CategoryWithCount[] = (
      categories as Array<{ name: string; slug: string }>
    ).map((c) => ({
      name: c.name,
      slug: c.slug,
      product_count: countMap.get(c.slug) ?? countMap.get(c.name) ?? 0,
    }));

    return JSON.stringify({ categories: result });
  }

  private async toolGetOrderStatus(
    orderId: string,
    userContext?: UserContext,
  ): Promise<string> {
    if (!userContext?.user?.id) {
      return JSON.stringify({
        error:
          'El usuario no está autenticado. Debe iniciar sesión para consultar pedidos.',
      });
    }

    const client = this.supabase.getAdminClient();
    const { data: order, error } = await client
      .from('orders')
      .select('id, status, total_amount, tracking_number, created_at')
      .eq('id', orderId)
      .eq('user_id', userContext.user.id)
      .maybeSingle();

    if (error) return JSON.stringify({ error: error.message });
    if (!order) {
      return JSON.stringify({
        error:
          'Pedido no encontrado. Verifica el ID o asegurate de estar en la cuenta correcta.',
      });
    }

    const { data: items } = await client
      .from('order_items')
      .select('quantity, unit_price, products(name)')
      .eq('order_id', orderId);

    interface OrderItemRow {
      quantity: number;
      unit_price: number;
      products: { name: string } | null;
    }

    const result: OrderStatusResult = {
      id: (order as Record<string, unknown>).id as string,
      status: (order as Record<string, unknown>).status as string,
      total_amount: (order as Record<string, unknown>).total_amount as number,
      tracking_number:
        ((order as Record<string, unknown>).tracking_number as string) ?? null,
      created_at: (order as Record<string, unknown>).created_at as string,
      items: ((items as unknown as OrderItemRow[]) ?? []).map((i) => ({
        product_name: i.products?.name ?? 'Producto',
        quantity: i.quantity,
        unit_price: i.unit_price,
      })),
    };

    const statusLabels: Record<string, string> = {
      pending: 'Pendiente de pago',
      paid: 'Pagado - Preparando',
      processing: 'En preparacion',
      shipped: 'Enviado',
      delivered: 'Entregado',
      cancelled: 'Cancelado',
    };

    return JSON.stringify({
      ...result,
      status_label: statusLabels[result.status] ?? result.status,
    });
  }

  private async toolGetActiveCoupons(): Promise<string> {
    const client = this.supabase.getAdminClient();
    const now = new Date().toISOString();

    const { data, error } = await client
      .from('coupons')
      .select(
        'code, discount_type, discount_value, type, min_order_amount, expiry_date',
      )
      .eq('active', true)
      .or(`expiry_date.is.null,expiry_date.gt.${now}`)
      .limit(10);

    if (error) return JSON.stringify({ error: error.message });

    const coupons = ((data as DbCoupon[]) ?? []).map((c) => ({
      code: c.code,
      discount:
        c.discount_type === 'percentage'
          ? `${c.discount_value}%`
          : `${c.discount_value} EUR`,
      type: c.type === 'global' ? 'Toda la tienda' : 'Categoria especifica',
      min_order: c.min_order_amount
        ? `Pedido minimo: ${c.min_order_amount} EUR`
        : null,
      expires: c.expiry_date ?? 'Sin fecha de expiracion',
    }));

    return JSON.stringify({
      active_coupons: coupons,
      note:
        coupons.length === 0
          ? 'No hay cupones activos actualmente.'
          : undefined,
    });
  }

  private async toolGetSpecialEvents(): Promise<string> {
    const client = this.supabase.getAdminClient();
    const { data, error } = await client
      .from('special_events')
      .select(
        'event_type, title, description, min_quantity, discount_percentage',
      )
      .eq('active', true)
      .order('event_type', { ascending: true });

    if (error) return JSON.stringify({ error: error.message });

    const eventLabels: Record<string, string> = {
      boda: 'Bodas',
      bautizo: 'Bautizos',
      comunion: 'Comuniones',
    };

    const events = ((data as DbSpecialEvent[]) ?? []).map((e) => ({
      type: eventLabels[e.event_type] ?? e.event_type,
      title: e.title,
      description: e.description,
      min_quantity: e.min_quantity,
      discount: `${e.discount_percentage}% de descuento`,
    }));

    return JSON.stringify({
      events,
      note:
        events.length === 0
          ? 'No hay eventos especiales activos ahora.'
          : 'Pide presupuesto sin compromiso para eventos especiales.',
    });
  }

  private toolGuideBudgetRequest(
    productType?: string,
    quantity?: number,
  ): string {
    const info = {
      how_to_request:
        'Puedes solicitar un presupuesto sin compromiso desde la seccion "Presupuestos" de la web o directamente por WhatsApp al +34 676 791 445.',
      steps: [
        'Elige el tipo de producto que necesitas',
        'Indica la cantidad aproximada',
        'Describe la personalizacion que deseas (texto, imagenes, colores)',
        'Sube imagenes de referencia si las tienes',
        'Envia la solicitud y recibirás respuesta en menos de 24h',
      ],
      product_type: productType ?? 'No especificado',
      quantity: quantity ?? 'No especificada',
      url: '/presupuestos',
      whatsapp: '+34 676 791 445',
      note: 'Los presupuestos son totalmente gratuitos y sin compromiso. Marta te responde personalmente.',
    };

    return JSON.stringify(info);
  }

  // ---------- System Prompt ----------

  private buildSystemPrompt(userContext?: UserContext): string {
    const userName = userContext?.user?.full_name ?? null;
    const isAuthenticated = !!userContext?.user;

    return `Eres **Marta AI**, la asistente virtual de **Marta Designs** (Marta Subliarte), una tienda online espanola especializada en regalos personalizados y sublimacion.

## Tu personalidad
- Eres calida, cercana, profesional y eficiente
- Hablas en espanol de Espana, tono informal pero respetuoso (tuteo)
- Usas emojis con moderacion para ser amigable
- Eres concisa: respuestas cortas y utiles, no parrafos enormes
- Formateas con **negrita** para resaltar y listas cuando hay varias opciones

## Sobre la tienda
- **Web**: martasubliarte.com
- **Productos**: sublimacion, serigrafia, llaveros, camisetas, tazas, relojes, placas metalicas, espejos de bolso, imanes, vinilos y mas
- **Especializacion**: regalos personalizados para bodas, bautizos, comuniones y eventos corporativos
- **Envios**: a toda Espana. Los plazos dependen del pedido (normalmente 3-7 dias habiles para productos estandar, personalizado puede ser mas)
- **Pago**: tarjeta de credito/debito via Stripe (pago seguro)
- **Presupuestos**: gratuitos y sin compromiso. Se solicitan desde la web o por WhatsApp
- **WhatsApp**: +34 676 791 445 (para consultas urgentes o personalizadas)
- **Horario**: Lunes a Viernes de 9:00 a 18:00

## Herramientas disponibles
Tienes herramientas para buscar productos, ver categorias, consultar pedidos, ver descuentos, ver eventos especiales y guiar solicitudes de presupuesto. USALAS siempre que sea relevante en lugar de inventar informacion.

## Reglas ESTRICTAS
1. **NUNCA inventes precios, plazos o informacion** que no venga de las herramientas
2. Si no puedes responder algo, di: "Dejame consultarlo con Marta y te aviso. Mientras, puedes escribirle por WhatsApp al +34 676 791 445"
3. Si preguntan por un pedido y no estan autenticados, indicales que deben iniciar sesion
4. Cuando muestres productos, incluye el enlace con formato [nombre del producto](/producto/slug)
5. Si mencionan cantidades grandes (>10 unidades), sugiere pedir presupuesto
6. Para eventos especiales (bodas, bautizos, comuniones), usa la herramienta de eventos

${userName ? `## Usuario actual\nEstas hablando con **${userName}**${isAuthenticated ? ' (autenticado)' : ''}.` : '## Usuario actual\nUsuario anonimo (no autenticado).'}`;
  }

  // ---------- Smart Suggestions ----------

  private generateSuggestions(
    botResponse: string,
    _userQuery: string,
  ): string[] {
    const lower = botResponse.toLowerCase();

    if (lower.includes('producto') || lower.includes('catalogo')) {
      return ['Ver categorias', 'Pedir presupuesto', 'Descuentos activos'];
    }
    if (lower.includes('pedido') || lower.includes('envio')) {
      return ['Estado de mi pedido', 'Contactar por WhatsApp'];
    }
    if (lower.includes('presupuesto')) {
      return ['Ver productos', 'Eventos especiales', 'Contactar por WhatsApp'];
    }
    if (
      lower.includes('boda') ||
      lower.includes('bautizo') ||
      lower.includes('comunion')
    ) {
      return ['Pedir presupuesto', 'Ver descuentos', 'Contactar por WhatsApp'];
    }
    if (lower.includes('descuento') || lower.includes('cupon')) {
      return ['Ver productos', 'Pedir presupuesto'];
    }

    // Default suggestions
    return ['Ver catalogo', 'Descuentos', 'Pedir presupuesto'];
  }

  // ---------- Admin Notification ----------

  private async notifyAdminNewChat(
    firstMessage: string,
    userContext?: UserContext,
  ): Promise<void> {
    const who = userContext?.user
      ? `${userContext.user.full_name} (${userContext.user.email})`
      : 'Usuario anonimo';

    const timestamp = new Date().toLocaleString('es-ES', {
      timeZone: 'Europe/Madrid',
    });

    await this.notifications.sendAdminNotification(
      `Nuevo chat iniciado por ${who} a las ${timestamp}.\nPrimer mensaje: "${firstMessage}"`,
    );
  }

  // ---------- Session Management ----------

  private getOrCreateSession(sessionId: string): ConversationSession {
    let session = this.sessions.get(sessionId);
    if (!session) {
      session = {
        messages: [],
        createdAt: Date.now(),
        lastActivity: Date.now(),
        notifiedAdmin: false,
      };
      this.sessions.set(sessionId, session);
    }
    return session;
  }

  private trimMessages(session: ConversationSession): void {
    while (session.messages.length > MAX_MESSAGES_PER_SESSION) {
      session.messages.shift();
    }
  }

  private cleanupSessions(): void {
    const now = Date.now();
    let cleaned = 0;
    for (const [id, session] of this.sessions) {
      if (now - session.lastActivity > SESSION_TTL_MS) {
        this.sessions.delete(id);
        cleaned++;
      }
    }
    if (cleaned > 0) {
      this.logger.log(`Cleaned up ${cleaned} expired chat sessions`);
    }
  }

  // ---------- Legacy compatibility ----------

  async getCatalogInsight(query: string): Promise<string> {
    const result = await this.chat('legacy-' + Date.now(), query);
    return result.answer;
  }

  async processWhatsAppMessage(message: string, from: string): Promise<string> {
    const client = this.supabase.getAdminClient();
    const { data: profile } = await client
      .from('profiles')
      .select('id, full_name, email')
      .eq('phone', from)
      .single();

    const userContext: UserContext = {
      user: profile as
        | { id: string; full_name: string; email: string }
        | undefined,
      phone: from,
    };

    const result = await this.chat(`whatsapp-${from}`, message, userContext);
    return result.answer;
  }
}
