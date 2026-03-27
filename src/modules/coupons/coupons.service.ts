import {
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { SupabaseService } from '../../common/supabase/supabase.service';
import type { DbCoupon } from '../../common/interfaces/database.interfaces';
import { CreateCouponDto } from './dto/create-coupon.dto';
import { UpdateCouponDto } from './dto/update-coupon.dto';

@Injectable()
export class CouponsService {
  constructor(private readonly supabaseService: SupabaseService) {}

  /**
   * Lista todos los cupones (Admin).
   */
  async findAll(): Promise<DbCoupon[]> {
    const client = this.supabaseService.getClient();
    const { data, error } = await client
      .from('coupons')
      .select(
        'id, code, discount_type, discount_value, type, category_id, min_quantity, min_order_amount, expiry_date, max_uses, current_uses, active, created_at',
      )
      .order('created_at', { ascending: false });

    if (error) throw new InternalServerErrorException(error.message);
    return (data as DbCoupon[]) || [];
  }

  /**
   * Obtiene cupones activos para el público.
   */
  async findActive(): Promise<DbCoupon[]> {
    const client = this.supabaseService.getClient();
    const now = new Date().toISOString();

    const { data, error } = await client
      .from('coupons')
      .select(
        'id, code, discount_type, discount_value, type, category_id, min_quantity, min_order_amount, expiry_date, max_uses, current_uses',
      )
      .eq('active', true)
      .or(`expiry_date.is.null,expiry_date.gt.${now}`)
      .order('created_at', { ascending: false });

    if (error) throw new InternalServerErrorException(error.message);

    // Filtro adicional de usos en memoria (o rpc si quisiéramos ser pro)
    return ((data as DbCoupon[]) || []).filter(
      (c) => c.max_uses === null || (c.current_uses ?? 0) < c.max_uses,
    );
  }

  /**
   * Obtiene cupones activos para una categoría.
   */
  async findByCategory(categoryId: string): Promise<DbCoupon[]> {
    const client = this.supabaseService.getClient();
    const now = new Date().toISOString();

    const { data, error } = await client
      .from('coupons')
      .select(
        'id, code, discount_type, discount_value, type, category_id, min_quantity, min_order_amount, expiry_date, max_uses, current_uses',
      )
      .eq('active', true)
      .eq('category_id', categoryId)
      .or(`expiry_date.is.null,expiry_date.gt.${now}`)
      .order('created_at', { ascending: false });

    if (error) throw new InternalServerErrorException(error.message);

    return ((data as DbCoupon[]) || []).filter(
      (c) => c.max_uses === null || (c.current_uses ?? 0) < c.max_uses,
    );
  }

  async findOne(id: string): Promise<DbCoupon> {
    const client = this.supabaseService.getClient();
    const { data, error } = await client
      .from('coupons')
      .select(
        'id, code, discount_type, discount_value, type, category_id, min_quantity, min_order_amount, expiry_date, max_uses, current_uses, active, created_at',
      )
      .eq('id', id)
      .single();

    if (error) {
      if (error.code === 'PGRST116') {
        throw new NotFoundException(`Coupon with ID ${id} not found`);
      }
      throw new InternalServerErrorException(error.message);
    }
    return data as DbCoupon;
  }

  async findByCode(code: string): Promise<DbCoupon> {
    const client = this.supabaseService.getClient();
    const { data, error } = await client
      .from('coupons')
      .select(
        'id, code, discount_type, discount_value, type, category_id, min_quantity, min_order_amount, expiry_date, max_uses, current_uses, active, created_at',
      )
      .ilike('code', code)
      .single();

    if (error) {
      if (error.code === 'PGRST116') {
        throw new NotFoundException(`Coupon with code ${code} not found`);
      }
      throw new InternalServerErrorException(error.message);
    }
    return data as DbCoupon;
  }

  async create(createCouponDto: CreateCouponDto): Promise<DbCoupon> {
    const admin = this.supabaseService.getAdminClient();
    const { data, error } = await admin
      .from('coupons')
      .insert(createCouponDto)
      .select(
        'id, code, discount_type, discount_value, type, category_id, min_quantity, min_order_amount, expiry_date, max_uses, current_uses, active, created_at',
      )
      .single();

    if (error) throw new InternalServerErrorException(error.message);
    return data as DbCoupon;
  }

  async update(
    id: string,
    updateCouponDto: UpdateCouponDto,
  ): Promise<DbCoupon> {
    const admin = this.supabaseService.getAdminClient();
    const { data, error } = await admin
      .from('coupons')
      .update(updateCouponDto)
      .eq('id', id)
      .select(
        'id, code, discount_type, discount_value, type, category_id, min_quantity, min_order_amount, expiry_date, max_uses, current_uses, active, created_at',
      )
      .single();

    if (error) {
      if (error.code === 'PGRST116') {
        throw new NotFoundException(`Coupon with ID ${id} not found`);
      }
      throw new InternalServerErrorException(error.message);
    }
    return data as DbCoupon;
  }

  async remove(id: string): Promise<void> {
    const admin = this.supabaseService.getAdminClient();
    const { error } = await admin.from('coupons').delete().eq('id', id);

    if (error) throw new InternalServerErrorException(error.message);
  }
}
