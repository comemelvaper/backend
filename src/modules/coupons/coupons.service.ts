import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { SupabaseService } from '../../common/supabase/supabase.service';
import type { DbCoupon } from '../../common/interfaces/database.interfaces';
import { CreateCouponDto } from './dto/create-coupon.dto';
import { UpdateCouponDto } from './dto/update-coupon.dto';

@Injectable()
export class CouponsService {
  constructor(
    @InjectPinoLogger(CouponsService.name)
    private readonly logger: PinoLogger,
    private readonly supabaseService: SupabaseService,
  ) {}

  /**
   * Lista todos los cupones (Admin).
   */
  async findAll(): Promise<DbCoupon[]> {
    const client = this.supabaseService.getAdminClient();
    const { data, error } = await client
      .from('coupons')
      .select(
        'id, code, discount_type, discount_value, type, category_id, min_quantity, min_order_amount, expiry_date, max_uses, current_uses, active, created_at',
      )
      .order('created_at', { ascending: false })
      .limit(200);

    if (error) throw new InternalServerErrorException(error.message);
    return (data as DbCoupon[]) || [];
  }

  /**
   * Obtiene cupones activos para el público.
   */
  async findActive(): Promise<DbCoupon[]> {
    const client = this.supabaseService.getAdminClient();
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
    const client = this.supabaseService.getAdminClient();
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
    const client = this.supabaseService.getAdminClient();
    const { data, error } = await client
      .from('coupons')
      .select(
        'id, code, discount_type, discount_value, type, category_id, min_quantity, min_order_amount, expiry_date, max_uses, current_uses, active, created_at',
      )
      .eq('id', id)
      .maybeSingle();

    if (error) throw new InternalServerErrorException(error.message);
    if (!data) throw new NotFoundException(`Cupón no encontrado: ${id}`);
    return data as DbCoupon;
  }

  async findByCode(code: string): Promise<DbCoupon> {
    const client = this.supabaseService.getAdminClient();
    const { data, error } = await client
      .from('coupons')
      .select(
        'id, code, discount_type, discount_value, type, category_id, min_quantity, min_order_amount, expiry_date, max_uses, current_uses, active, created_at',
      )
      .ilike('code', code)
      .maybeSingle();

    if (error) throw new InternalServerErrorException(error.message);
    if (!data) throw new NotFoundException(`El código de cupón '${code}' no existe`);
    return data as DbCoupon;
  }

  /**
   * Validates a coupon code for use in an order.
   * Returns the coupon if valid, throws descriptive errors otherwise.
   */
  async validateCoupon(code: string, orderAmount?: number): Promise<DbCoupon> {
    const coupon = await this.findByCode(code);

    if (!coupon.active) {
      throw new BadRequestException(`El código de cupón '${code}' no está activo`);
    }

    // Check expiry
    if (coupon.expiry_date) {
      const expiryDate = new Date(coupon.expiry_date);
      if (expiryDate < new Date()) {
        const formatted = expiryDate.toLocaleDateString('es-ES');
        throw new BadRequestException(`Este cupón expiró el ${formatted}`);
      }
    }

    // Check max uses
    if (coupon.max_uses !== null && (coupon.current_uses ?? 0) >= coupon.max_uses) {
      throw new BadRequestException('Este cupón ya alcanzó su límite de usos');
    }

    // Check min order amount
    if (
      coupon.min_order_amount !== null &&
      orderAmount !== undefined &&
      orderAmount < coupon.min_order_amount
    ) {
      throw new BadRequestException(
        `Pedido mínimo de ${coupon.min_order_amount}€ para usar este cupón`,
      );
    }

    return coupon;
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

  async update(id: string, updateCouponDto: UpdateCouponDto): Promise<DbCoupon> {
    const admin = this.supabaseService.getAdminClient();
    const { data, error } = await admin
      .from('coupons')
      .update(updateCouponDto)
      .eq('id', id)
      .select(
        'id, code, discount_type, discount_value, type, category_id, min_quantity, min_order_amount, expiry_date, max_uses, current_uses, active, created_at',
      )
      .maybeSingle();

    if (error) throw new InternalServerErrorException(error.message);
    if (!data) throw new NotFoundException(`Cupón no encontrado: ${id}`);
    return data as DbCoupon;
  }

  async remove(id: string): Promise<void> {
    const admin = this.supabaseService.getAdminClient();

    const { data: existing, error: fetchError } = await admin
      .from('coupons')
      .select('id')
      .eq('id', id)
      .maybeSingle();

    if (fetchError) throw new InternalServerErrorException(fetchError.message);
    if (!existing) throw new NotFoundException(`Cupón no encontrado: ${id}`);

    const { error } = await admin.from('coupons').delete().eq('id', id);
    if (error) throw new InternalServerErrorException(error.message);
  }
}
