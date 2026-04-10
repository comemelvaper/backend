import {
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { SupabaseService } from '../../common/supabase/supabase.service';
import type { DbSpecialEvent } from '../../common/interfaces/database.interfaces';
import type { CreateSpecialEventDto } from './dto/create-special-event.dto';
import type { UpdateSpecialEventDto } from './dto/update-special-event.dto';

const SPECIAL_EVENT_COLUMNS =
  'id, event_type, title, description, min_quantity, discount_percentage, photo_urls, active, created_at, updated_at';

@Injectable()
export class SpecialEventsService {
  constructor(private readonly supabaseService: SupabaseService) {}

  /**
   * Returns all active events ordered by type and creation date.
   * Used by the public-facing page.
   */
  async getAllActive(): Promise<DbSpecialEvent[]> {
    const client = this.supabaseService.getAdminClient();
    const { data, error } = await client
      .from('special_events')
      .select(SPECIAL_EVENT_COLUMNS)
      .eq('active', true)
      .order('event_type', { ascending: true })
      .order('created_at', { ascending: true })
      .limit(200);
    if (error) throw new InternalServerErrorException(error.message);
    return data as DbSpecialEvent[];
  }

  /**
   * Returns ALL events (active + inactive).
   * Admin-only.
   */
  async getAll(): Promise<DbSpecialEvent[]> {
    const client = this.supabaseService.getAdminClient();
    const { data, error } = await client
      .from('special_events')
      .select(SPECIAL_EVENT_COLUMNS)
      .order('event_type', { ascending: true })
      .order('created_at', { ascending: false })
      .limit(200);
    if (error) throw new InternalServerErrorException(error.message);
    return data as DbSpecialEvent[];
  }

  async create(dto: CreateSpecialEventDto): Promise<DbSpecialEvent> {
    const admin = this.supabaseService.getAdminClient();
    const { data, error } = await admin
      .from('special_events')
      .insert({
        event_type: dto.event_type,
        title: dto.title,
        description: dto.description ?? null,
        min_quantity: dto.min_quantity,
        discount_percentage: dto.discount_percentage,
        photo_urls: dto.photo_urls,
        active: dto.active ?? true,
      })
      .select(SPECIAL_EVENT_COLUMNS)
      .single();
    if (error) throw new InternalServerErrorException(error.message);
    return data as DbSpecialEvent;
  }

  async update(
    id: string,
    dto: UpdateSpecialEventDto,
  ): Promise<DbSpecialEvent> {
    const admin = this.supabaseService.getAdminClient();
    const { data, error } = await admin
      .from('special_events')
      .update(dto)
      .eq('id', id)
      .select(SPECIAL_EVENT_COLUMNS)
      .single();
    if (error) {
      if (error.code === 'PGRST116') {
        throw new NotFoundException(`Evento especial no encontrado: ${id}`);
      }
      throw new InternalServerErrorException(error.message);
    }
    return data as DbSpecialEvent;
  }

  async delete(id: string): Promise<void> {
    const admin = this.supabaseService.getAdminClient();
    const { error } = await admin.from('special_events').delete().eq('id', id);
    if (error) throw new InternalServerErrorException(error.message);
  }
}
