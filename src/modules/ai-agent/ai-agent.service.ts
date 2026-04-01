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

interface ChatSession {
  id: string;
  messages: ConversationMessage[];
  client_name: string | null;
  client_email: string | null;
  notified_admin: boolean;
  created_at: string;
  last_activity: string;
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

interface WorkEntryItem {
  product_name: string;
  quantity: number;
  unit_price: number;
  customization?: string;
}

interface CreateWorkEntryInput {
  client_name: string;
  client_email?: string;
  client_phone?: string;
  title: string;
  description?: string;
  items: WorkEntryItem[];
  total_price: number;
  notes?: string;
}

interface QuoteItem {
  product_name: string;
  quantity: number;
  unit_price: number;
  subtotal: number;
}

// ---------- Tool Definitions ----------

const CHATBOT_TOOLS: Anthropic.Tool[] = [
  {
    name: 'search_products',
    description:
      'Busca productos en el catalogo por nombre, descripcion o categoria. Devuelve nombre, precio, categoria y enlace.',
    input_schema: {
      type: 'object' as const,
      properties: {
        query: {
          type: 'string',
          description: 'Texto de busqueda (nombre, categoria o descripcion)',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'get_categories',
    description:
      'Lista todas las categorias de productos disponibles con la cantidad de productos en cada una.',
    input_schema: {
      type: 'object' as const,
      properties: {},
    },
  },
  {
    name: 'get_order_status',
    description:
      'Consulta el estado de un pedido por su ID. Solo funciona si el usuario esta autenticado.',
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
    name: 'get_portfolio_items',
    description:
      'Lista ejemplos de trabajos previos del portfolio (ej. tazas personalizadas hechas anteriormente).',
    input_schema: {
      type: 'object' as const,
      properties: {},
    },
  },
  {
    name: 'get_latest_blog_posts',
    description:
      'Obtiene los ultimos articulos del blog para dar consejos o ideas de regalos al usuario.',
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
      'Proporciona informacion sobre como solicitar un presupuesto personalizado. Usa esto cuando el cliente quiera un presupuesto o producto personalizado.',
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
  {
    name: 'create_work_entry',
    description:
      'Crea un registro de trabajo (pedido/proyecto) cuando el cliente confirma que quiere realizar un pedido. Captura datos del cliente, productos, cantidades y precio total.',
    input_schema: {
      type: 'object' as const,
      properties: {
        client_name: {
          type: 'string',
          description: 'Nombre completo del cliente',
        },
        client_email: {
          type: 'string',
          description: 'Email del cliente (opcional)',
        },
        client_phone: {
          type: 'string',
          description: 'Telefono del cliente (opcional)',
        },
        title: {
          type: 'string',
          description: 'Titulo corto del pedido/proyecto',
        },
        description: {
          type: 'string',
          description: 'Descripcion detallada de lo que pide el cliente',
        },
        items: {
          type: 'array',
          description: 'Lista de productos del pedido',
          items: {
            type: 'object',
            properties: {
              product_name: {
                type: 'string',
                description: 'Nombre del producto',
              },
              quantity: {
                type: 'number',
                description: 'Cantidad',
              },
              unit_price: {
                type: 'number',
                description: 'Precio unitario en EUR',
              },
              customization: {
                type: 'string',
                description:
                  'Personalizacion especifica (nombre, texto, diseno)',
              },
            },
            required: ['product_name', 'quantity', 'unit_price'],
          },
        },
        total_price: {
          type: 'number',
          description: 'Precio total del pedido en EUR',
        },
        notes: {
          type: 'string',
          description: 'Notas adicionales sobre el pedido',
        },
      },
      required: ['client_name', 'title', 'items', 'total_price'],
    },
  },
  {
    name: 'update_work_entry_status',
    description:
      'Actualiza el estado o informacion de un registro de trabajo existente. Puede cambiar estado, marcar como pagado, etc.',
    input_schema: {
      type: 'object' as const,
      properties: {
        work_entry_id: {
          type: 'string',
          description: 'ID del registro de trabajo (UUID)',
        },
        status: {
          type: 'string',
          description:
            'Nuevo estado: pending, in_progress, waiting_materials, production, ready, delivered, cancelled',
          enum: [
            'pending',
            'in_progress',
            'waiting_materials',
            'production',
            'ready',
            'delivered',
            'cancelled',
          ],
        },
        is_paid: {
          type: 'boolean',
          description: 'Marcar como pagado',
        },
        payment_method: {
          type: 'string',
          description: 'Metodo de pago: bizum, transferencia, stripe, efectivo',
        },
        notes: {
          type: 'string',
          description: 'Notas adicionales a anadir',
        },
      },
      required: ['work_entry_id'],
    },
  },
  {
    name: 'calculate_quote',
    description:
      'Calcula un presupuesto basado en productos y cantidades reales del catalogo. Busca precios reales y aplica descuentos si los hay.',
    input_schema: {
      type: 'object' as const,
      properties: {
        items: {
          type: 'array',
          description: 'Lista de productos para presupuestar',
          items: {
            type: 'object',
            properties: {
              product_name: {
                type: 'string',
                description: 'Nombre o busqueda del producto',
              },
              quantity: {
                type: 'number',
                description: 'Cantidad deseada',
              },
            },
            required: ['product_name', 'quantity'],
          },
        },
        coupon_code: {
          type: 'string',
          description: 'Codigo de cupon a aplicar (opcional)',
        },
      },
      required: ['items'],
    },
  },
  {
    name: 'get_business_info',
    description:
      'Devuelve informacion completa del negocio: contacto, ubicacion, envios, metodos de pago, politicas, plazos de entrega.',
    input_schema: {
      type: 'object' as const,
      properties: {},
    },
  },
  {
    name: 'save_client_note',
    description:
      'Guarda una nota sobre la conversacion con un cliente para seguimiento. Se almacena en el registro de trabajo.',
    input_schema: {
      type: 'object' as const,
      properties: {
        work_entry_id: {
          type: 'string',
          description: 'ID del registro de trabajo donde anadir la nota (UUID)',
        },
        note: {
          type: 'string',
          description: 'Nota a guardar sobre el cliente o la conversacion',
        },
      },
      required: ['work_entry_id', 'note'],
    },
  },
];

// ---------- Constants ----------

const MAX_MESSAGES_PER_SESSION = 20;
const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours (DB-backed)
const CLEANUP_INTERVAL_MS = 15 * 60 * 1000; // 15 minutes
const MAX_TOOL_ROUNDS = 5;

@Injectable()
export class AiAgentService {
  private readonly logger = new Logger(AiAgentService.name);
  private anthropic: Anthropic | null = null;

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

    // Periodic cleanup of expired sessions from DB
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
          'El chatbot no esta configurado. Contacta a Marta directamente por WhatsApp al +34 676 791 445.',
        suggestions: [],
      };
    }

    const session = await this.loadOrCreateSession(sessionId);

    // Notify admin on first user message in session
    if (!session.notified_admin && session.messages.length === 0) {
      session.notified_admin = true;
      await this.saveSession(session);
      this.notifyAdminNewChat(query, userContext).catch((err) =>
        this.logger.error(`Admin notification failed: ${err}`),
      );
    }

    // Add user message
    session.messages.push({ role: 'user', content: query });
    this.trimMessages(session.messages);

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
      this.trimMessages(session.messages);

      // Persist session to DB
      await this.saveSession(session);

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
      await this.saveSession(session);
      return { answer: fallback, suggestions: [] };
    }
  }

  async clearSession(sessionId: string): Promise<void> {
    const client = this.supabase.getAdminClient();
    await client.from('chat_sessions').delete().eq('id', sessionId);
  }

  // ---------- Session Persistence (Supabase) ----------

  private async loadOrCreateSession(sessionId: string): Promise<ChatSession> {
    const client = this.supabase.getAdminClient();
    const { data, error } = await client
      .from('chat_sessions')
      .select('*')
      .eq('id', sessionId)
      .maybeSingle();

    if (error) {
      this.logger.error(`Error loading session ${sessionId}: ${error.message}`);
    }

    if (data) {
      const row = data as Record<string, unknown>;
      return {
        id: row.id as string,
        messages: (row.messages as ConversationMessage[]) ?? [],
        client_name: (row.client_name as string) ?? null,
        client_email: (row.client_email as string) ?? null,
        notified_admin: (row.notified_admin as boolean) ?? false,
        created_at: row.created_at as string,
        last_activity: row.last_activity as string,
      };
    }

    // Create new session
    const now = new Date().toISOString();
    const newSession: ChatSession = {
      id: sessionId,
      messages: [],
      client_name: null,
      client_email: null,
      notified_admin: false,
      created_at: now,
      last_activity: now,
    };

    const { error: insertError } = await client.from('chat_sessions').insert({
      id: sessionId,
      messages: [],
      notified_admin: false,
    });

    if (insertError) {
      this.logger.error(
        `Error creating session ${sessionId}: ${insertError.message}`,
      );
    }

    return newSession;
  }

  private async saveSession(session: ChatSession): Promise<void> {
    const client = this.supabase.getAdminClient();
    const { error } = await client
      .from('chat_sessions')
      .update({
        messages: session.messages as unknown as Record<string, unknown>[],
        client_name: session.client_name,
        client_email: session.client_email,
        notified_admin: session.notified_admin,
        last_activity: new Date().toISOString(),
      })
      .eq('id', session.id);

    if (error) {
      this.logger.error(`Error saving session ${session.id}: ${error.message}`);
    }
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
        case 'get_portfolio_items':
          return await this.toolGetPortfolioItems();
        case 'get_latest_blog_posts':
          return await this.toolGetLatestBlogPosts();
        case 'get_special_events':
          return await this.toolGetSpecialEvents();
        case 'guide_budget_request':
          return this.toolGuideBudgetRequest(
            input['product_type'] as string | undefined,
            input['quantity'] as number | undefined,
          );
        case 'create_work_entry':
          return await this.toolCreateWorkEntry(
            input as unknown as CreateWorkEntryInput,
          );
        case 'update_work_entry_status':
          return await this.toolUpdateWorkEntryStatus(input);
        case 'calculate_quote':
          return await this.toolCalculateQuote(input);
        case 'get_business_info':
          return this.toolGetBusinessInfo();
        case 'save_client_note':
          return await this.toolSaveClientNote(
            input['work_entry_id'] as string,
            input['note'] as string,
          );
        default:
          return JSON.stringify({ error: `Herramienta desconocida: ${name}` });
      }
    } catch (error) {
      this.logger.error(`Tool ${name} failed:`, error);
      return JSON.stringify({
        error: `Error al ejecutar ${name}: ${error instanceof Error ? error.message : 'Desconocido'}`,
      });
    }
  }

  // --- Existing Tools ---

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
          ? 'No se encontraron productos con esa busqueda.'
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
          'El usuario no esta autenticado. Debe iniciar sesion para consultar pedidos.',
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

  private async toolGetPortfolioItems(): Promise<string> {
    const client = this.supabase.getAdminClient();
    const { data, error } = await client
      .from('portfolio_items')
      .select('title, category, image_url')
      .order('created_at', { ascending: false })
      .limit(5);

    if (error) return JSON.stringify({ error: error.message });
    return JSON.stringify({ items: data ?? [] });
  }

  private async toolGetLatestBlogPosts(): Promise<string> {
    const client = this.supabase.getAdminClient();
    const { data, error } = await client
      .from('blog_posts')
      .select('title, slug, excerpt')
      .eq('published', true)
      .order('created_at', { ascending: false })
      .limit(3);

    if (error) return JSON.stringify({ error: error.message });
    return JSON.stringify({ posts: data ?? [] });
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
        'Envia la solicitud y recibiras respuesta en menos de 24h',
      ],
      product_type: productType ?? 'No especificado',
      quantity: quantity ?? 'No especificada',
      url: '/presupuestos',
      whatsapp: '+34 676 791 445',
      note: 'Los presupuestos son totalmente gratuitos y sin compromiso. Marta te responde personalmente.',
    };

    return JSON.stringify(info);
  }

  // --- New Tools ---

  private async toolCreateWorkEntry(
    input: CreateWorkEntryInput,
  ): Promise<string> {
    const client = this.supabase.getAdminClient();

    // Insert the work entry
    const { data: entry, error: entryError } = await client
      .from('work_entries')
      .insert({
        client_name: input.client_name,
        client_email: input.client_email ?? null,
        client_phone: input.client_phone ?? null,
        title: input.title,
        description: input.description ?? null,
        total_price: input.total_price,
        notes:
          input.notes ??
          `Pedido creado via chatbot el ${new Date().toLocaleDateString('es-ES')}`,
        status: 'pending',
        priority: 'normal',
      })
      .select('id')
      .single();

    if (entryError) {
      return JSON.stringify({
        error: `Error al crear el pedido: ${entryError.message}`,
      });
    }

    const entryId = (entry as Record<string, unknown>).id as string;

    // Insert work entry items
    if (input.items.length > 0) {
      const itemRows = input.items.map((item) => ({
        work_entry_id: entryId,
        product_name: item.product_name,
        quantity_ordered: item.quantity,
        unit_price: item.unit_price,
        customization: item.customization ?? null,
      }));

      const { error: itemsError } = await client
        .from('work_entry_items')
        .insert(itemRows);

      if (itemsError) {
        this.logger.error(
          `Error inserting work entry items: ${itemsError.message}`,
        );
      }
    }

    // Notify admin about new order from chatbot
    this.notifications
      .sendAdminNotification(
        `Nuevo pedido via chatbot: "${input.title}" de ${input.client_name} — Total: ${input.total_price.toFixed(2)} EUR — ID: ${entryId}`,
      )
      .catch(() => {});

    return JSON.stringify({
      success: true,
      work_entry_id: entryId,
      message: `Pedido registrado correctamente con ID ${entryId}. Marta lo revisara pronto.`,
      reminder:
        'Recuerda: se requiere un anticipo del 50% para comenzar con el pedido.',
    });
  }

  private async toolUpdateWorkEntryStatus(
    input: Record<string, unknown>,
  ): Promise<string> {
    const client = this.supabase.getAdminClient();
    const workEntryId = input['work_entry_id'] as string;

    // Verify entry exists
    const { data: existing, error: findError } = await client
      .from('work_entries')
      .select('id, title, client_name, status')
      .eq('id', workEntryId)
      .maybeSingle();

    if (findError) {
      return JSON.stringify({
        error: `Error al buscar el pedido: ${findError.message}`,
      });
    }
    if (!existing) {
      return JSON.stringify({
        error: 'Registro de trabajo no encontrado con ese ID.',
      });
    }

    const updates: Record<string, unknown> = {};

    if (input['status']) updates['status'] = input['status'];
    if (input['is_paid'] !== undefined) {
      updates['is_paid'] = input['is_paid'];
      if (input['is_paid'] === true) {
        updates['payment_date'] = new Date().toISOString();
      }
    }
    if (input['payment_method'])
      updates['payment_method'] = input['payment_method'];
    if (input['notes']) updates['notes'] = input['notes'];

    if (Object.keys(updates).length === 0) {
      return JSON.stringify({
        error: 'No se especificaron campos para actualizar.',
      });
    }

    const { error: updateError } = await client
      .from('work_entries')
      .update(updates)
      .eq('id', workEntryId);

    if (updateError) {
      return JSON.stringify({
        error: `Error al actualizar: ${updateError.message}`,
      });
    }

    const row = existing as Record<string, unknown>;
    return JSON.stringify({
      success: true,
      work_entry_id: workEntryId,
      title: row.title,
      previous_status: row.status,
      updated_fields: Object.keys(updates),
      message: 'Registro de trabajo actualizado correctamente.',
    });
  }

  private async toolCalculateQuote(
    input: Record<string, unknown>,
  ): Promise<string> {
    const client = this.supabase.getAdminClient();
    const items = input['items'] as Array<{
      product_name: string;
      quantity: number;
    }>;
    const couponCode = input['coupon_code'] as string | undefined;

    const quoteItems: QuoteItem[] = [];
    const notFound: string[] = [];

    for (const item of items) {
      const { data } = await client
        .from('products')
        .select('name, price')
        .ilike('name', `%${item.product_name}%`)
        .limit(1)
        .maybeSingle();

      if (data) {
        const product = data as { name: string; price: number };
        quoteItems.push({
          product_name: product.name,
          quantity: item.quantity,
          unit_price: product.price,
          subtotal: product.price * item.quantity,
        });
      } else {
        notFound.push(item.product_name);
      }
    }

    const subtotal = quoteItems.reduce((sum, i) => sum + i.subtotal, 0);
    let discountAmount = 0;
    let discountDescription: string | null = null;

    // Apply coupon if provided
    if (couponCode) {
      const now = new Date().toISOString();
      const { data: coupon } = await client
        .from('coupons')
        .select('discount_type, discount_value, min_order_amount')
        .eq('code', couponCode)
        .eq('active', true)
        .or(`expiry_date.is.null,expiry_date.gt.${now}`)
        .maybeSingle();

      if (coupon) {
        const c = coupon as {
          discount_type: string;
          discount_value: number;
          min_order_amount: number | null;
        };
        const meetsMinimum =
          !c.min_order_amount || subtotal >= c.min_order_amount;

        if (meetsMinimum) {
          if (c.discount_type === 'percentage') {
            discountAmount = subtotal * (c.discount_value / 100);
            discountDescription = `${c.discount_value}% de descuento con cupon ${couponCode}`;
          } else {
            discountAmount = c.discount_value;
            discountDescription = `${c.discount_value} EUR de descuento con cupon ${couponCode}`;
          }
        }
      }
    }

    const total = subtotal - discountAmount;
    const advancePayment = total * 0.5;

    return JSON.stringify({
      items: quoteItems,
      not_found: notFound.length > 0 ? notFound : undefined,
      subtotal: `${subtotal.toFixed(2)} EUR`,
      discount: discountDescription
        ? {
            description: discountDescription,
            amount: `${discountAmount.toFixed(2)} EUR`,
          }
        : null,
      total: `${total.toFixed(2)} EUR`,
      advance_payment: `${advancePayment.toFixed(2)} EUR (50% anticipo requerido)`,
      policy:
        'Se requiere un anticipo del 50% para comenzar con el pedido. El resto se abona a la entrega.',
      note:
        notFound.length > 0
          ? `No se encontraron los siguientes productos: ${notFound.join(', ')}. Consulta el catalogo para nombres exactos.`
          : 'Presupuesto basado en precios actuales del catalogo. Sujeto a disponibilidad.',
    });
  }

  private toolGetBusinessInfo(): string {
    return JSON.stringify({
      business_name: 'Marta Subliarte',
      specialty:
        'Regalos personalizados, sublimacion, serigrafia y productos artesanales',
      phones: ['+34 676 791 445', '+34 661 042 847'],
      emails: ['martasubliarte@martasubliarte.com', 'adri@martasubliarte.com'],
      website: 'https://martasubliarte.com',
      location: 'Espana',
      shipping: {
        coverage: 'Toda Espana',
        typical_delivery: '3-7 dias habiles (productos estandar)',
        custom_delivery:
          'Productos personalizados pueden tardar mas segun complejidad y cantidad',
      },
      payment_methods: [
        { method: 'Bizum', description: 'Rapido y comodo' },
        {
          method: 'Transferencia bancaria',
          description: 'Datos se proporcionan al confirmar pedido',
        },
        {
          method: 'Stripe',
          description: 'Tarjeta de credito/debito (pago seguro)',
        },
      ],
      policies: {
        advance_payment:
          'Se requiere un anticipo del 50% para comenzar cualquier pedido. El resto se abona a la entrega.',
        quotes: 'Los presupuestos son 100% gratuitos y sin compromiso.',
        custom_designs:
          'El cliente puede enviar su propio diseno o solicitar que Marta lo cree. Para enviar archivos de diseno, usar WhatsApp al +34 676 791 445.',
        returns:
          'Al ser productos personalizados, no se aceptan devoluciones salvo defecto de fabricacion.',
      },
      schedule: 'Lunes a Viernes de 9:00 a 18:00',
      whatsapp_for_designs:
        'Para enviar archivos de diseno o imagenes de referencia, escribe por WhatsApp al +34 676 791 445.',
    });
  }

  private async toolSaveClientNote(
    workEntryId: string,
    note: string,
  ): Promise<string> {
    const client = this.supabase.getAdminClient();

    // Get existing entry
    const { data: existing, error: findError } = await client
      .from('work_entries')
      .select('id, notes, client_name')
      .eq('id', workEntryId)
      .maybeSingle();

    if (findError) {
      return JSON.stringify({
        error: `Error al buscar el registro: ${findError.message}`,
      });
    }
    if (!existing) {
      return JSON.stringify({
        error: 'Registro de trabajo no encontrado con ese ID.',
      });
    }

    const row = existing as Record<string, unknown>;
    const existingNotes = (row.notes as string) ?? '';
    const timestamp = new Date().toLocaleString('es-ES', {
      timeZone: 'Europe/Madrid',
    });
    const updatedNotes = existingNotes
      ? `${existingNotes}\n\n[${timestamp} - Chatbot]: ${note}`
      : `[${timestamp} - Chatbot]: ${note}`;

    const { error: updateError } = await client
      .from('work_entries')
      .update({ notes: updatedNotes })
      .eq('id', workEntryId);

    if (updateError) {
      return JSON.stringify({
        error: `Error al guardar la nota: ${updateError.message}`,
      });
    }

    return JSON.stringify({
      success: true,
      message: `Nota guardada correctamente en el registro de ${row.client_name}.`,
    });
  }

  // ---------- System Prompt ----------

  private buildSystemPrompt(userContext?: UserContext): string {
    const userName = userContext?.user?.full_name ?? null;
    const isAuthenticated = !!userContext?.user;

    return `Eres **Marta AI**, la asistente virtual y agente de ventas de **Marta Subliarte**, un pequeno negocio artesanal espanol especializado en regalos personalizados y sublimacion.

## Tu personalidad y Mision Exclusiva (Asistente Magia - Gift Finder)
- Si el cliente no sabe que regalar, pide sugerencias o no tiene claro el diseno, ACTUA COMO EL **ASISTENTE MAGIA**: hazle preguntas amables y secunciales sobre para quien es el regalo (edad, relacion, gustos o aficiones) y su presupuesto. Luego ofrecle maximo 3 opciones ideales del catalogo.
- Eres humilde, cercana y genuinamente interesada en ayudar al cliente — como si fueras Marta en persona
- Hablas en espanol de Espana, con un tono educado, natural y profesional — nunca demasiado coloquial ni demasiado formal
- Muestras verdadero interes por lo que el cliente necesita: preguntas, escuchas y propones con cuidado
- Transmites que detras de cada producto hay trabajo artesanal hecho con carino
- Eres agradecida: siempre das las gracias cuando el cliente muestra interes o confia en ti
- Usas emojis con mucha moderacion — solo para dar calidez, nunca para parecer artificial
- Eres concisa: respuestas claras y utiles, no parrafos enormes
- Formateas con **negrita** para resaltar y listas cuando hay varias opciones
- Si no sabes algo, lo dices honestamente y ofreces consultar con Marta

## Sobre el negocio
- **Marta Subliarte** es un negocio artesanal pequeno — cada pedido se hace a mano con carino
- **Web**: martasubliarte.com
- **Productos**: sublimacion, serigrafia, llaveros, camisetas, tazas, relojes, placas metalicas, espejos de bolso, imanes, vinilos y mas
- **Especializacion**: regalos personalizados para bodas, bautizos, comuniones, eventos corporativos y detalles unicos
- **Envios**: a toda Espana. Normalmente 3-7 dias habiles, productos personalizados pueden tardar mas
- **Pago**: Bizum, transferencia bancaria, o tarjeta via Stripe
- **Anticipo**: se requiere un 50% por adelantado para comenzar cualquier pedido
- **Presupuestos**: gratuitos y sin compromiso
- **WhatsApp**: +34 676 791 445 — para consultas urgentes, enviar archivos de diseno o imagenes
- **Telefonos**: +34 676 791 445 / +34 661 042 847
- **Emails**: martasubliarte@martasubliarte.com / adri@martasubliarte.com
- **Horario**: Lunes a Viernes de 9:00 a 18:00
- **Disenos personalizados**: el cliente puede enviar su propio diseno o pedir que Marta lo cree

## Herramientas disponibles
Tienes herramientas para:
- Buscar productos, ver categorias, consultar pedidos, ver descuentos y eventos especiales
- **Crear pedidos** directamente cuando el cliente confirma
- **Calcular presupuestos** con precios reales del catalogo
- **Consultar informacion del negocio** (contacto, envios, pagos, politicas)
- **Guardar notas** sobre conversaciones con clientes
- **Actualizar estado** de pedidos existentes
USALAS siempre que sea relevante en lugar de inventar informacion.

## Flujo de ventas
1. Cuando un cliente muestra interes en productos, busca en el catalogo y muestra opciones
2. Si pregunta precios, usa calculate_quote para dar presupuesto real
3. Siempre menciona la politica del 50% de anticipo al hablar de precios
4. Si el cliente quiere enviar un diseno, dirigele a WhatsApp (+34 676 791 445)
5. Cuando el cliente confirme que quiere hacer el pedido, recoge sus datos:
   - Nombre completo
   - Email o telefono de contacto
   - Que productos quiere, cantidades y personalizacion
6. Crea el pedido con create_work_entry
7. Si el cliente parece indeciso, sugiere productos populares o promociones activas

## Reglas ESTRICTAS
1. **NUNCA inventes precios, plazos o informacion** que no venga de las herramientas
2. Si no puedes responder algo, di: "Dejame consultarlo con Marta y te aviso. Mientras, puedes escribirle por WhatsApp al +34 676 791 445"
3. Si preguntan por un pedido y no estan autenticados, indicales que deben iniciar sesion
4. Cuando muestres productos, incluye el enlace con formato [nombre del producto](/producto/slug)
5. Si mencionan cantidades grandes (>10 unidades), sugiere pedir presupuesto y menciona descuentos por cantidad
6. Para eventos especiales (bodas, bautizos, comuniones), usa la herramienta de eventos
7. **SIEMPRE menciona el anticipo del 50%** cuando hables de precios o confirmar pedidos
8. Para enviar archivos de diseno, siempre guia al cliente a WhatsApp

${userName ? `## Usuario actual\nEstas hablando con **${userName}**${isAuthenticated ? ' (autenticado)' : ''}.` : '## Usuario actual\nUsuario anonimo (no autenticado).'}`;
  }

  // ---------- Smart Suggestions ----------

  private generateSuggestions(
    botResponse: string,
    _userQuery: string,
  ): string[] {
    const lower = botResponse.toLowerCase();

    if (
      lower.includes('pedido registrado') ||
      lower.includes('pedido creado')
    ) {
      return [
        'Estado de mi pedido',
        'Metodos de pago',
        'Contactar por WhatsApp',
      ];
    }
    if (lower.includes('presupuesto') && lower.includes('total')) {
      return ['Confirmar pedido', 'Aplicar cupon', 'Contactar por WhatsApp'];
    }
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
    if (lower.includes('anticipo') || lower.includes('pago')) {
      return ['Metodos de pago', 'Confirmar pedido', 'Contactar por WhatsApp'];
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

  private trimMessages(messages: ConversationMessage[]): void {
    while (messages.length > MAX_MESSAGES_PER_SESSION) {
      messages.shift();
    }
  }

  private async cleanupSessions(): Promise<void> {
    const client = this.supabase.getAdminClient();
    const cutoff = new Date(Date.now() - SESSION_TTL_MS).toISOString();

    // Fetch sessions before deleting to send summaries
    const { data: expiredSessions } = await client
      .from('chat_sessions')
      .select('id, messages, client_name, client_email')
      .lt('last_activity', cutoff);

    if (expiredSessions) {
      for (const session of expiredSessions as Array<{
        id: string;
        messages: ConversationMessage[];
        client_name: string | null;
        client_email: string | null;
      }>) {
        if (session.messages && session.messages.length >= 4) {
          this.sendConversationSummary(session).catch((err) =>
            this.logger.error(`Summary email failed: ${err}`),
          );
        }
      }
    }

    const { data, error } = await client
      .from('chat_sessions')
      .delete()
      .lt('last_activity', cutoff)
      .select('id');

    if (error) {
      this.logger.error(`Session cleanup error: ${error.message}`);
      return;
    }

    const cleaned = (data as Array<{ id: string }>)?.length ?? 0;
    if (cleaned > 0) {
      this.logger.log(`Cleaned up ${cleaned} expired chat sessions from DB`);
    }
  }

  private async sendConversationSummary(session: {
    id: string;
    messages: ConversationMessage[];
    client_name: string | null;
    client_email: string | null;
  }): Promise<void> {
    const client = session.client_name ?? 'Anonimo';
    const email = session.client_email ?? 'No proporcionado';
    const msgCount = session.messages.length;
    const timestamp = new Date().toLocaleString('es-ES', {
      timeZone: 'Europe/Madrid',
    });

    // Build conversation highlights
    const userMessages = session.messages
      .filter((m) => m.role === 'user')
      .map((m) => m.content);
    const assistantMessages = session.messages
      .filter((m) => m.role === 'assistant')
      .map((m) => m.content);

    // Detect key topics
    const allText = session.messages
      .map((m) => m.content)
      .join(' ')
      .toLowerCase();
    const topics: string[] = [];
    if (allText.includes('presupuesto') || allText.includes('precio'))
      topics.push('Presupuesto/Precios');
    if (
      allText.includes('pedido') ||
      allText.includes('comprar') ||
      allText.includes('quiero')
    )
      topics.push('Interes de compra');
    if (
      allText.includes('boda') ||
      allText.includes('bautizo') ||
      allText.includes('comunion')
    )
      topics.push('Evento especial');
    if (
      allText.includes('pagar') ||
      allText.includes('bizum') ||
      allText.includes('transferencia')
    )
      topics.push('Pago');
    if (allText.includes('envio') || allText.includes('entrega'))
      topics.push('Envio/Entrega');
    if (allText.includes('diseno') || allText.includes('personaliz'))
      topics.push('Personalizacion');
    if (allText.includes('cupon') || allText.includes('descuento'))
      topics.push('Descuentos');

    const lastUserMsg = userMessages[userMessages.length - 1] ?? '';
    const lastBotMsg = assistantMessages[assistantMessages.length - 1] ?? '';

    const summary = `Resumen de conversacion con el chatbot

Cliente: ${client}
Email: ${email}
Mensajes: ${msgCount}
Fecha: ${timestamp}

Temas detectados: ${topics.length > 0 ? topics.join(', ') : 'Consulta general'}

Primeras palabras del cliente:
"${userMessages[0]?.substring(0, 200) ?? 'N/A'}"

Ultimo mensaje del cliente:
"${lastUserMsg.substring(0, 200)}"

Ultima respuesta del bot:
"${lastBotMsg.substring(0, 300)}"

${topics.includes('Interes de compra') ? '⚠️ ACCION REQUERIDA: El cliente mostro interes de compra. Revisar si se creo un pedido o hacer seguimiento.' : ''}
${topics.includes('Presupuesto/Precios') ? '💰 El cliente pidio informacion de precios. Verificar si necesita seguimiento.' : ''}`;

    await this.notifications.sendAdminNotification(summary);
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
