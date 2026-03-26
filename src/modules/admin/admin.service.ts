import {
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { SupabaseService } from '../../common/supabase/supabase.service';
import type {
  DbProfile,
  DbOrder,
  DbDesignProposal,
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

  constructor(private readonly supabaseService: SupabaseService) {}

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
  async getCustomerHistory(search: string): Promise<CustomerHistoryResponse> {
    const client = this.supabaseService.getClient();

    // 1. Buscar el perfil por email o nombre
    const { data: profiles, error: pError } = await client
      .from('profiles')
      .select('*')
      .or(`email.ilike.%${search}%,full_name.ilike.%${search}%`);

    if (pError) throw new InternalServerErrorException(pError.message);
    if (!profiles || profiles.length === 0)
      throw new NotFoundException('Cliente no encontrado');

    const customer = profiles[0] as DbProfile;

    // 2. Cargar Pedidos y Presupuestos en paralelo para máxima velocidad (Promise.all)
    const [ordersRes, budgetsRes] = await Promise.all([
      client
        .from('orders')
        .select('*')
        .eq('user_id', customer.id)
        .order('created_at', { ascending: false }),
      client
        .from('design_proposals')
        .select('*')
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
  ): Promise<PaginatedResponse<DbProfile>> {
    const client = this.supabaseService.getClient();
    const page = pagination.page ?? 1;
    const limit = pagination.limit ?? 20;
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    const { count } = await client
      .from('profiles')
      .select('*', { count: 'exact', head: true });

    const { data, error } = await client
      .from('profiles')
      .select('*')
      .order('full_name', { ascending: true })
      .range(from, to);

    if (error) throw new InternalServerErrorException(error.message);

    const total = count ?? 0;
    return {
      data: (data ?? []) as DbProfile[],
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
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
  }

  /**
   * Obtiene la configuración global del sitio.
   */
  async getSiteConfig(key: string): Promise<string | null> {
    const client = this.supabaseService.getClient();
    const { data, error } = await client
      .from('site_config')
      .select('value')
      .eq('key', key)
      .single();

    if (error) {
      if (error.code === 'PGRST116') return null; // No encontrado
      throw new InternalServerErrorException(
        `Error al obtener configuración: ${error.message}`,
      );
    }
    return data?.value || null;
  }

  /**
   * Sube una imagen al bucket de productos usando el rol de administrador.
   */
  async uploadImage(file: Express.Multer.File): Promise<string> {
    const client = this.supabaseService.getClient();
    const fileName = `${Math.random().toString(36).substring(2)}-${Date.now()}.${file.originalname.split('.').pop()}`;
    const path = `products/${fileName}`;

    const { error } = await client.storage
      .from('product-images')
      .upload(path, file.buffer, {
        contentType: file.mimetype,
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
   * Sube múltiples imágenes al bucket de productos en paralelo.
   */
  async uploadImages(files: Express.Multer.File[]): Promise<string[]> {
    if (!files || files.length === 0) return [];

    // Subir en paralelo para optimizar tiempo
    return Promise.all(files.map((file) => this.uploadImage(file)));
  }
}
