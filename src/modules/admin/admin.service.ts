import {
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { CouponsService } from '../coupons/coupons.service';
import { NotificationsService } from '../notifications/notifications.service';
import { SiteConfigService } from '../site-config/site-config.service';
import { SendCouponBulkDto } from './dto/send-coupon-bulk.dto';
import type {
  DbProfile,
  DbOrder,
  DbDesignProposal,
  DbProduct,
  CustomerWithStatus,
} from '../../common/interfaces/database.interfaces';
import type {
  PaginationDto,
  PaginatedResponse,
} from '../../common/dto/pagination.dto';
import {
  sanitizeOrders,
  sanitizeBudgets,
  SanitizedOrder,
  SanitizedBudget,
} from '../../common/utils/sanitize-response';

interface CustomerHistoryResponse {
  customer: DbProfile;
  orders: SanitizedOrder[];
  budgets: SanitizedBudget[];
  stats: {
    totalSpent: number;
    pendingBudgets: number;
  };
}

@Injectable()
export class AdminService {
  private readonly logger = new Logger(AdminService.name);

  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly couponsService: CouponsService,
    private readonly notificationsService: NotificationsService,
    private readonly siteConfigService: SiteConfigService,
  ) {}

  /**
   * Elimina un usuario de auth + su perfil en cascada.
   * Usa service_role para poder llamar auth.admin.deleteUser().
   */
  async deleteUser(userId: string): Promise<void> {
    const { error } = await this.supabaseService
      .getAdminClient()
      .auth.admin.deleteUser(userId);

    if (error) {
      this.logger.error(`Error deleting user ${userId}: ${error.message}`);
      throw new InternalServerErrorException(
        `Error al eliminar usuario: ${error.message}`,
      );
    }

    this.logger.log(`User ${userId} deleted by admin`);
  }

  /**
   * Vista 360 del Cliente: Consolida toda la actividad del usuario.
   * Diseñado para alta carga mediante queries optimizadas.
   */
  async getCustomerHistory(userId: string): Promise<CustomerHistoryResponse> {
    const client = this.supabaseService.getAdminClient();

    // 1. Buscar el perfil por UUID del usuario
    const { data: profile, error: pError } = await client
      .from('profiles')
      .select(
        'id, full_name, email, phone, address, role, two_factor_enabled, created_at, updated_at',
      )
      .eq('id', userId)
      .maybeSingle();

    if (pError) throw new InternalServerErrorException(pError.message);
    if (!profile) throw new NotFoundException('Cliente no encontrado');

    const customer = profile as DbProfile;

    // 2. Cargar Pedidos y Presupuestos en paralelo para máxima velocidad (Promise.all)
    const [ordersRes, budgetsRes] = await Promise.all([
      client
        .from('orders')
        .select(
          'id, user_id, full_name, email, phone, address, total_amount, discount_amount, status, payment_intent_id, tracking_number, updated_at, created_at',
        )
        .eq('user_id', customer.id)
        .order('created_at', { ascending: false }),
      client
        .from('design_proposals')
        .select(
          'id, user_id, title, description, status, design_file_url, budget_url, admin_pdf_url, client_pdf_url, final_price, admin_notes, proposed_details, phone, guest_email, guest_name, images_urls, created_at, updated_at',
        )
        .eq('user_id', customer.id)
        .order('created_at', { ascending: false }),
    ]);

    const dbOrders = (ordersRes.data ?? []) as DbOrder[];
    const dbBudgets = (budgetsRes.data ?? []) as DbDesignProposal[];

    return {
      customer,
      orders: sanitizeOrders(dbOrders),
      budgets: sanitizeBudgets(dbBudgets),
      stats: {
        totalSpent: dbOrders.reduce((acc, o) => acc + (o.total_amount || 0), 0),
        pendingBudgets: dbBudgets.filter((b) => b.status === 'requested')
          .length,
      },
    };
  }

  async getAllCustomersPaginated(
    pagination: PaginationDto,
  ): Promise<PaginatedResponse<CustomerWithStatus>> {
    const adminClient = this.supabaseService.getAdminClient();
    const page = pagination.page ?? 1;
    const limit = pagination.limit ?? 20;

    const { data: authData, error: authError } =
      await adminClient.auth.admin.listUsers({ page, perPage: limit });

    if (authError) throw new InternalServerErrorException(authError.message);

    const userIds = authData.users.map((u) => u.id);

    const { data: profiles, error: profilesError } = await adminClient
      .from('profiles')
      .select(
        'id, full_name, email, phone, address, role, two_factor_enabled, created_at, updated_at',
      )
      .in('id', userIds.length > 0 ? userIds : ['none']);

    if (profilesError)
      throw new InternalServerErrorException(profilesError.message);

    const profileMap = new Map<string, DbProfile>(
      ((profiles ?? []) as DbProfile[]).map((p) => [p.id, p]),
    );

    const customers: CustomerWithStatus[] = authData.users.map((authUser) => {
      const profile = profileMap.get(authUser.id);
      return {
        id: authUser.id,
        email: authUser.email ?? '',
        full_name: profile?.full_name ?? '',
        phone: profile?.phone ?? '',
        address: profile?.address ?? null,
        avatar_url: profile?.avatar_url ?? null,
        role: profile?.role ?? 'user',
        two_factor_enabled: profile?.two_factor_enabled ?? false,
        design_preferences: profile?.design_preferences ?? null,
        is_disabled: profile?.is_disabled ?? false,
        created_at: authUser.created_at,
        updated_at: profile?.updated_at ?? authUser.created_at,
        email_confirmed: authUser.email_confirmed_at !== null,
      };
    });

    const total = (authData as { total?: number }).total ?? customers.length;
    return {
      data: customers,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async sendCouponBulk(
    dto: SendCouponBulkDto,
  ): Promise<{ sent: number; failed: number }> {
    const coupon = await this.couponsService.findOne(dto.couponId);
    const adminClient = this.supabaseService.getAdminClient();

    // SINGLE call to get all users (instead of N calls inside the map)
    const { data: authData, error: authError } =
      await adminClient.auth.admin.listUsers({ perPage: 1000 });
    if (authError) throw new InternalServerErrorException(authError.message);
    const authUserMap = new Map(authData.users.map((u) => [u.id, u]));

    // Batch-fetch profiles in a single query
    const { data: allProfiles } = await adminClient
      .from('profiles')
      .select('id, full_name')
      .in('id', dto.userIds);
    const profileMap = new Map<string, string>(
      (allProfiles ?? []).map((p: { id: string; full_name: string | null }) => [
        p.id,
        p.full_name ?? 'Cliente',
      ]),
    );

    const results = await Promise.allSettled(
      dto.userIds.map(async (userId) => {
        const authUser = authUserMap.get(userId); // O(1) lookup — no extra API call
        if (!authUser?.email) {
          this.logger.warn(
            `sendCouponBulk: skipping userId ${userId} — no email`,
          );
          throw new Error(`User ${userId} has no email`);
        }

        const name = profileMap.get(userId) ?? 'Cliente';
        await this.notificationsService.sendCouponGift(
          authUser.email,
          name,
          coupon,
        );
      }),
    );

    const sent = results.filter((r) => r.status === 'fulfilled').length;
    const failed = results.filter((r) => r.status === 'rejected').length;

    this.logger.log(`sendCouponBulk: sent=${sent}, failed=${failed}`);
    return { sent, failed };
  }

  /**
   * Actualiza la configuración global del sitio.
   */
  async updateSiteConfig(key: string, value: string): Promise<void> {
    const client = this.supabaseService.getAdminClient();
    const { error } = await client
      .from('site_config')
      .update({
        value,
        updated_at: new Date().toISOString(),
      })
      .eq('key', key);

    if (error) {
      throw new InternalServerErrorException(
        `Error al actualizar configuración: ${error.message}`,
      );
    }

    // Invalidate the in-memory cache so reads get fresh data
    this.siteConfigService.invalidateCache(key);
  }

  /**
   * Obtiene la configuración global del sitio.
   * Delegated to SiteConfigService so the 1-hour in-memory cache is hit first.
   */
  async getSiteConfig(key: string): Promise<string | null> {
    return this.siteConfigService.getConfig(key);
  }

  /**
   * Dashboard KPIs: Revenue comparativo, órdenes y budgets pendientes.
   * Ejecuta todas las queries en paralelo para minimizar latencia.
   */
  async getDashboardKpis(): Promise<{
    revenueThisMonth: number;
    revenueLastMonth: number;
    revenueGrowth: string | null;
    ordersThisMonth: number;
    ordersLastMonth: number;
    pendingBudgets: number;
    pendingOrders: number;
  }> {
    const client = this.supabaseService.getAdminClient();
    const now = new Date();
    const startOfMonth = new Date(
      now.getFullYear(),
      now.getMonth(),
      1,
    ).toISOString();
    const startOfLastMonth = new Date(
      now.getFullYear(),
      now.getMonth() - 1,
      1,
    ).toISOString();
    const endOfLastMonth = new Date(
      now.getFullYear(),
      now.getMonth(),
      0,
      23,
      59,
      59,
    ).toISOString();

    const [ordersThisMonth, ordersLastMonth, pendingBudgets, pendingOrders] =
      await Promise.all([
        client
          .from('orders')
          .select('total_amount', { count: 'exact' })
          .gte('created_at', startOfMonth)
          .neq('status', 'cancelled'),
        client
          .from('orders')
          .select('total_amount', { count: 'exact' })
          .gte('created_at', startOfLastMonth)
          .lte('created_at', endOfLastMonth)
          .neq('status', 'cancelled'),
        client
          .from('work_entries')
          .select('id', { count: 'exact', head: true })
          .eq('status', 'pending'),
        client
          .from('orders')
          .select('id', { count: 'exact', head: true })
          .eq('status', 'pending'),
      ]);

    const revenueThisMonth = (ordersThisMonth.data ?? []).reduce(
      (sum, o) => sum + ((o.total_amount as number) || 0),
      0,
    );
    const revenueLastMonth = (ordersLastMonth.data ?? []).reduce(
      (sum, o) => sum + ((o.total_amount as number) || 0),
      0,
    );

    const revenueGrowth =
      revenueLastMonth > 0
        ? (
            ((revenueThisMonth - revenueLastMonth) / revenueLastMonth) *
            100
          ).toFixed(1)
        : null;

    return {
      revenueThisMonth,
      revenueLastMonth,
      revenueGrowth,
      ordersThisMonth: ordersThisMonth.count ?? 0,
      ordersLastMonth: ordersLastMonth.count ?? 0,
      pendingBudgets: pendingBudgets.count ?? 0,
      pendingOrders: pendingOrders.count ?? 0,
    };
  }

  async getAllProductTags(): Promise<string[]> {
    const client = this.supabaseService.getAdminClient();
    const { data, error } = await client.rpc('get_distinct_product_tags');

    if (error) {
      // Fallback: fetch all tags arrays and flatten in JS
      this.logger.warn(
        `rpc get_distinct_product_tags failed (${error.message}), falling back to JS flatten`,
      );
      const { data: products, error: pErr } = await client
        .from('products')
        .select('tags');
      if (pErr) throw new InternalServerErrorException(pErr.message);
      const all = (products ?? []).flatMap(
        (p: { tags: string[] }) => p.tags ?? [],
      );
      return [...new Set(all)].sort();
    }

    return ((data ?? []) as Array<{ tag: string }>).map((r) => r.tag);
  }

  async updateProductTags(
    productId: string,
    tags: string[],
  ): Promise<DbProduct> {
    const client = this.supabaseService.getAdminClient();
    const { data, error } = await client
      .from('products')
      .update({ tags, updated_at: new Date().toISOString() })
      .eq('id', productId)
      .select(
        'id, name, slug, description, price, category, images, stock, is_bestseller, tags, created_at, updated_at',
      )
      .single();

    if (error) throw new InternalServerErrorException(error.message);
    if (!data) throw new NotFoundException(`Product ${productId} not found`);
    return data as DbProduct;
  }

  async batchUpdateTags(
    productIds: string[],
    tags: string[],
    mode: 'add' | 'remove' | 'replace',
  ): Promise<{ updated: number }> {
    const client = this.supabaseService.getAdminClient();

    if (mode === 'replace') {
      const { error, count } = await client
        .from('products')
        .update({ tags, updated_at: new Date().toISOString() })
        .in('id', productIds);
      if (error) throw new InternalServerErrorException(error.message);
      return { updated: count ?? productIds.length };
    }

    // For add/remove we need current tags per product — single SELECT with IN
    const { data: products, error: fetchErr } = await client
      .from('products')
      .select('id, tags')
      .in('id', productIds);

    if (fetchErr) throw new InternalServerErrorException(fetchErr.message);

    const upsertPayload = (products ?? []).map(
      (p: { id: string; tags: string[] }) => {
        const current: string[] = p.tags ?? [];
        const next =
          mode === 'add'
            ? [...new Set([...current, ...tags])]
            : current.filter((t) => !tags.includes(t));
        return { id: p.id, tags: next, updated_at: new Date().toISOString() };
      },
    );

    // Single bulk upsert — one DB round-trip instead of N individual UPDATEs
    const { error: upsertErr, count } = await client
      .from('products')
      .upsert(upsertPayload, { onConflict: 'id' });

    if (upsertErr) throw new InternalServerErrorException(upsertErr.message);
    return { updated: count ?? upsertPayload.length };
  }

  /**
   * Sube una imagen al bucket de productos usando el rol de administrador.
   */
  async uploadImage(
    file: Express.Multer.File,
    folder = 'products',
  ): Promise<string> {
    const client = this.supabaseService.getAdminClient();
    const ext = file.originalname.split('.').pop() ?? 'bin';
    const fileName = `${crypto.randomUUID()}-${Date.now()}.${ext}`;
    const path = `${folder}/${fileName}`;

    const { error } = await client.storage
      .from('product-images')
      .upload(path, file.buffer, {
        contentType: file.mimetype,
        cacheControl: '31536000',
        upsert: true,
      });

    if (error) {
      throw new InternalServerErrorException(
        `Error al subir imagen a Supabase: ${error.message}`,
      );
    }

    const { data } = client.storage.from('product-images').getPublicUrl(path);
    return data.publicUrl;
  }

  /**
   * Sube múltiples imágenes al bucket en paralelo.
   */
  async uploadImages(
    files: Express.Multer.File[],
    folder = 'products',
  ): Promise<string[]> {
    if (!files || files.length === 0) return [];

    // Subir en paralelo para optimizar tiempo
    return Promise.all(files.map((file) => this.uploadImage(file, folder)));
  }
}
