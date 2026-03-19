import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { Product } from './entities/product.entity';

@Injectable()
export class ProductsService {
  constructor(private supabaseService: SupabaseService) {}

  async findAll(): Promise<Product[]> {
    const client = this.supabaseService.getClient();
    const { data, error } = await client
      .from('products')
      .select('*')
      .order('name', { ascending: true });

    if (error) {
      throw new InternalServerErrorException(`Supabase Error: ${error.message}`);
    }

    return data as Product[];
  }

  async findOne(id: string): Promise<Product> {
    const client = this.supabaseService.getClient();
    const { data, error } = await client
      .from('products')
      .select('*')
      .eq('id', id)
      .single();

    if (error) {
      throw new InternalServerErrorException(`Supabase Error: ${error.message}`);
    }

    return data as Product;
  }
}
