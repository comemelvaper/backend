import { Injectable, InternalServerErrorException, NotFoundException } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { DbPromo } from '../../common/interfaces/database.interfaces';
import { CreatePromoDto, UpdatePromoDto } from './dto/promo.dto';

const PROMO_COLUMNS = 'id, coupon_code, text_es, text_en, active, created_at';
const CACHE_KEY_ACTIVE = 'promos:active';
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

@Injectable()
export class PromosService {
  private readonly TABLE = 'promos';
  private readonly cache = new Map<string, CacheEntry<unknown>>();

  constructor(
    @InjectPinoLogger(PromosService.name)
    private readonly logger: PinoLogger,
    private readonly supabase: SupabaseService,
  ) {}

  private invalidateCache(): void {
    this.cache.delete(CACHE_KEY_ACTIVE);
  }

  async getActivePromos(): Promise<DbPromo[]> {
    const hit = this.cache.get(CACHE_KEY_ACTIVE);
    if (hit && hit.expiresAt > Date.now()) return hit.data as DbPromo[];

    const { data, error } = await this.supabase
      .getAdminClient()
      .from(this.TABLE)
      .select(PROMO_COLUMNS)
      .eq('active', true)
      .order('created_at', { ascending: false });

    if (error) {
      this.logger.error(`Error fetching active promos: ${error.message}`);
      throw new InternalServerErrorException('Error al recuperar las promociones activas');
    }

    const result = (data ?? []) as DbPromo[];
    this.cache.set(CACHE_KEY_ACTIVE, {
      data: result,
      expiresAt: Date.now() + CACHE_TTL_MS,
    });
    return result;
  }

  async getAllPromos(): Promise<DbPromo[]> {
    const { data, error } = await this.supabase
      .getAdminClient()
      .from(this.TABLE)
      .select(PROMO_COLUMNS)
      .order('created_at', { ascending: false })
      .limit(200);

    if (error) {
      this.logger.error(`Error fetching all promos: ${error.message}`);
      throw new InternalServerErrorException('Error al recuperar todas las promociones');
    }

    return (data ?? []) as DbPromo[];
  }

  async createPromo(dto: CreatePromoDto): Promise<DbPromo> {
    // Explicit field whitelist — defense in depth on top of global ValidationPipe.
    const { data, error } = await this.supabase
      .getAdminClient()
      .from(this.TABLE)
      .insert({
        coupon_code: dto.coupon_code,
        text_es: dto.text_es,
        text_en: dto.text_en,
        active: dto.active ?? true,
      })
      .select(PROMO_COLUMNS)
      .single();

    if (error) {
      this.logger.error(`Error creating promo: ${error.message}`);
      throw new InternalServerErrorException('Error al crear la promoción');
    }

    this.invalidateCache();
    return data as DbPromo;
  }

  async updatePromo(id: string, dto: UpdatePromoDto): Promise<DbPromo> {
    // Explicit field whitelist (partial update — skip undefined keys).
    const patch: Partial<DbPromo> = {};
    if (dto.coupon_code !== undefined) patch.coupon_code = dto.coupon_code;
    if (dto.text_es !== undefined) patch.text_es = dto.text_es;
    if (dto.text_en !== undefined) patch.text_en = dto.text_en;
    if (dto.active !== undefined) patch.active = dto.active;

    const { data, error } = await this.supabase
      .getAdminClient()
      .from(this.TABLE)
      .update(patch)
      .eq('id', id)
      .select(PROMO_COLUMNS)
      .maybeSingle();

    if (error) {
      this.logger.error(`Error updating promo ${id}: ${error.message}`);
      throw new InternalServerErrorException('Error al actualizar la promoción');
    }

    if (!data) throw new NotFoundException(`Promoción no encontrada: ${id}`);
    this.invalidateCache();
    return data as DbPromo;
  }

  async deletePromo(id: string): Promise<void> {
    const { error } = await this.supabase.getAdminClient().from(this.TABLE).delete().eq('id', id);

    if (error) {
      this.logger.error(`Error deleting promo ${id}: ${error.message}`);
      throw new InternalServerErrorException('Error al eliminar la promoción');
    }

    this.invalidateCache();
  }
}
