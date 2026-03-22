import {
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { SupabaseService } from '../../common/supabase/supabase.service';
import type { Coupon } from './entities/coupon.entity';
import { CreateCouponDto } from './dto/create-coupon.dto';
import { UpdateCouponDto } from './dto/update-coupon.dto';

@Injectable()
export class CouponsService {
  constructor(private readonly supabaseService: SupabaseService) {}

  async findAll(): Promise<Coupon[]> {
    const client = this.supabaseService.getClient();
    const { data, error } = await client
      .from('coupons')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) throw new InternalServerErrorException(error.message);
    return data as Coupon[];
  }

  async findOne(id: string): Promise<Coupon> {
    const client = this.supabaseService.getClient();
    const { data, error } = await client
      .from('coupons')
      .select('*')
      .eq('id', id)
      .single();

    if (error) {
      if (error.code === 'PGRST116') {
        throw new NotFoundException(`Coupon with ID ${id} not found`);
      }
      throw new InternalServerErrorException(error.message);
    }
    return data as Coupon;
  }

  async findByCode(code: string): Promise<Coupon> {
    const client = this.supabaseService.getClient();
    const { data, error } = await client
      .from('coupons')
      .select('*')
      .eq('code', code)
      .single();

    if (error) {
      if (error.code === 'PGRST116') {
        throw new NotFoundException(`Coupon with code ${code} not found`);
      }
      throw new InternalServerErrorException(error.message);
    }
    return data as Coupon;
  }

  async create(createCouponDto: CreateCouponDto): Promise<Coupon> {
    const client = this.supabaseService.getClient();
    const { data, error } = await client
      .from('coupons')
      .insert(createCouponDto)
      .select()
      .single();

    if (error) throw new InternalServerErrorException(error.message);
    return data as Coupon;
  }

  async update(id: string, updateCouponDto: UpdateCouponDto): Promise<Coupon> {
    const client = this.supabaseService.getClient();
    const { data, error } = await client
      .from('coupons')
      .update(updateCouponDto)
      .eq('id', id)
      .select()
      .single();

    if (error) {
      if (error.code === 'PGRST116') {
        throw new NotFoundException(`Coupon with ID ${id} not found`);
      }
      throw new InternalServerErrorException(error.message);
    }
    return data as Coupon;
  }

  async remove(id: string): Promise<void> {
    const client = this.supabaseService.getClient();
    const { error } = await client.from('coupons').delete().eq('id', id);

    if (error) throw new InternalServerErrorException(error.message);
  }
}
