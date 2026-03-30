import {
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { DbPromo } from '../../common/interfaces/database.interfaces';
import { CreatePromoDto, UpdatePromoDto } from './dto/promo.dto';

const PROMO_COLUMNS = 'id, coupon_code, text_es, text_en, active, created_at';

@Injectable()
export class PromosService {
  private readonly logger = new Logger(PromosService.name);
  private readonly TABLE = 'promos';

  constructor(private readonly supabase: SupabaseService) {}

  async getActivePromos(): Promise<DbPromo[]> {
    const { data, error } = await this.supabase
      .getAdminClient()
      .from(this.TABLE)
      .select(PROMO_COLUMNS)
      .eq('active', true)
      .order('created_at', { ascending: false });

    if (error) {
      this.logger.error(`Error fetching active promos: ${error.message}`);
      throw new InternalServerErrorException(
        'Error al recuperar las promociones activas',
      );
    }

    return (data ?? []) as DbPromo[];
  }

  async getAllPromos(): Promise<DbPromo[]> {
    const { data, error } = await this.supabase
      .getAdminClient()
      .from(this.TABLE)
      .select(PROMO_COLUMNS)
      .order('created_at', { ascending: false });

    if (error) {
      this.logger.error(`Error fetching all promos: ${error.message}`);
      throw new InternalServerErrorException(
        'Error al recuperar todas las promociones',
      );
    }

    return (data ?? []) as DbPromo[];
  }

  async createPromo(dto: CreatePromoDto): Promise<DbPromo> {
    const { data, error } = await this.supabase
      .getAdminClient()
      .from(this.TABLE)
      .insert({
        ...dto,
        active: dto.active ?? true,
      })
      .select(PROMO_COLUMNS)
      .single();

    if (error) {
      this.logger.error(`Error creating promo: ${error.message}`);
      throw new InternalServerErrorException('Error al crear la promoción');
    }

    return data as DbPromo;
  }

  async updatePromo(id: string, dto: UpdatePromoDto): Promise<DbPromo> {
    const { data, error } = await this.supabase
      .getAdminClient()
      .from(this.TABLE)
      .update(dto)
      .eq('id', id)
      .select(PROMO_COLUMNS)
      .maybeSingle();

    if (error) {
      this.logger.error(`Error updating promo ${id}: ${error.message}`);
      throw new InternalServerErrorException(
        'Error al actualizar la promoción',
      );
    }

    if (!data) throw new NotFoundException(`Promoción no encontrada: ${id}`);
    return data as DbPromo;
  }

  async deletePromo(id: string): Promise<void> {
    const { error } = await this.supabase
      .getAdminClient()
      .from(this.TABLE)
      .delete()
      .eq('id', id);

    if (error) {
      this.logger.error(`Error deleting promo ${id}: ${error.message}`);
      throw new InternalServerErrorException('Error al eliminar la promoción');
    }
  }
}
