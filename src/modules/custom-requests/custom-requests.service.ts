import {
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { NotificationsService } from '../notifications/notifications.service';
import type { DbCustomRequest } from '../../common/interfaces/database.interfaces';
import type {
  PaginationDto,
  PaginatedResponse,
} from '../../common/dto/pagination.dto';

interface CreateCustomRequestInput {
  description: string;
  images_urls?: string[];
  guest_email?: string;
  guest_name?: string;
  guest_phone?: string;
}

interface RespondCustomRequestInput {
  admin_response: string;
  proposed_price: number;
}

@Injectable()
export class CustomRequestsService {
  private readonly logger = new Logger(CustomRequestsService.name);

  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly notificationsService: NotificationsService,
  ) {}

  private readonly SELECT_FIELDS =
    'id, user_id, guest_email, guest_name, guest_phone, description, images_urls, status, admin_response, proposed_price, responded_at, created_at, updated_at';

  /**
   * Get custom requests: user gets own, admin gets all.
   */
  async findAll(
    userId: string | null,
    role: string,
    pagination: PaginationDto,
  ): Promise<PaginatedResponse<DbCustomRequest>> {
    const client = this.supabaseService.getAdminClient();
    const page = pagination.page ?? 1;
    const limit = pagination.limit ?? 20;
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    let countQuery = client
      .from('custom_requests')
      .select('id', { count: 'exact', head: true });
    let dataQuery = client.from('custom_requests').select(this.SELECT_FIELDS);

    if (role !== 'admin' && userId) {
      countQuery = countQuery.eq('user_id', userId);
      dataQuery = dataQuery.eq('user_id', userId);
    }

    const { count } = await countQuery;
    const { data, error } = await dataQuery
      .order('created_at', { ascending: false })
      .range(from, to);

    if (error) {
      this.logger.error(`Error fetching custom requests: ${error.message}`);
      throw new InternalServerErrorException(
        'Error al cargar las solicitudes. Intentá de nuevo.',
      );
    }

    const total = count ?? 0;
    return {
      data: (data ?? []) as DbCustomRequest[],
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  /**
   * Create a custom request. Authenticated users or guests with email+phone.
   */
  async create(
    dto: CreateCustomRequestInput,
    userId: string | null,
  ): Promise<DbCustomRequest> {
    const client = this.supabaseService.getAdminClient();

    const { data, error } = await client
      .from('custom_requests')
      .insert({
        user_id: userId,
        guest_email: userId ? null : (dto.guest_email ?? null),
        guest_name: userId ? null : (dto.guest_name ?? null),
        guest_phone: userId ? null : (dto.guest_phone ?? null),
        description: dto.description,
        images_urls: dto.images_urls ?? null,
        status: 'pending',
      })
      .select(this.SELECT_FIELDS)
      .single();

    if (error) {
      this.logger.error(`Error creating custom request: ${error.message}`);
      throw new InternalServerErrorException(
        'Error al crear la solicitud. Intentá de nuevo.',
      );
    }

    // Notify admin(s)
    const clientName = dto.guest_name ?? 'Cliente registrado';
    this.notificationsService
      .sendAdminNotification(
        `Nueva solicitud personalizada de ${clientName}: "${dto.description.slice(0, 100)}"`,
      )
      .catch((e) => this.logger.error(`Email error: ${e}`));

    return data as DbCustomRequest;
  }

  /**
   * Admin responds with price + message.
   */
  async respond(
    id: string,
    dto: RespondCustomRequestInput,
  ): Promise<DbCustomRequest> {
    const client = this.supabaseService.getAdminClient();

    const { data: existing, error: fetchError } = await client
      .from('custom_requests')
      .select('id, user_id, guest_email, guest_name, status')
      .eq('id', id)
      .single();

    if (fetchError || !existing)
      throw new NotFoundException('Solicitud no encontrada');

    if (existing.status !== 'pending') {
      throw new ForbiddenException('Esta solicitud ya fue respondida');
    }

    const { data, error } = await client
      .from('custom_requests')
      .update({
        admin_response: dto.admin_response,
        proposed_price: dto.proposed_price,
        status: 'responded',
        responded_at: new Date().toISOString(),
      })
      .eq('id', id)
      .select(this.SELECT_FIELDS)
      .single();

    if (error) {
      this.logger.error(`Error responding to custom request: ${error.message}`);
      throw new InternalServerErrorException(
        'Error al responder la solicitud. Intentá de nuevo.',
      );
    }

    // Notify client via email
    const clientEmail =
      existing.guest_email ?? (await this.getUserEmail(existing.user_id));
    if (clientEmail) {
      const clientName = existing.guest_name ?? 'Cliente';
      this.notificationsService
        .sendCustomRequestResponse(
          clientEmail,
          clientName,
          dto.admin_response,
          dto.proposed_price,
        )
        .catch((e) => this.logger.error(`Email error: ${e}`));
    }

    return data as DbCustomRequest;
  }

  private async getUserEmail(userId: string | null): Promise<string | null> {
    if (!userId) return null;
    const client = this.supabaseService.getAdminClient();
    const { data } = await client
      .from('profiles')
      .select('email')
      .eq('id', userId)
      .single();
    return data?.email ?? null;
  }
}
