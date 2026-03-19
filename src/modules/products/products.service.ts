import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { SupabaseService } from '../../common/supabase/supabase.service';
import type { Product } from './entities/product.entity';

@Injectable()
export class ProductsService {
  constructor(private readonly supabaseService: SupabaseService) {}

  async findAll(): Promise<Product[]> {
    const client = this.supabaseService.getClient();
    const { data, error } = await client
      .from('products')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) throw new InternalServerErrorException(error.message);
    return data as Product[];
  }

  async findOne(id: string): Promise<Product> {
    const client = this.supabaseService.getClient();
    const { data, error } = await client
      .from('products')
      .select('*')
      .eq('id', id)
      .single();
    if (error) throw new InternalServerErrorException(error.message);
    return data as Product;
  }

  /**
   * Crea un nuevo producto.
   */
  async create(product: Partial<Product>): Promise<Product> {
    const client = this.supabaseService.getClient();
    const { data, error } = await client
      .from('products')
      .insert(product)
      .select()
      .single();
    if (error) throw new InternalServerErrorException(error.message);
    return data as Product;
  }

  /**
   * Actualiza un producto existente.
   */
  async update(id: string, product: Partial<Product>): Promise<Product> {
    const client = this.supabaseService.getClient();
    const { data, error } = await client
      .from('products')
      .update(product)
      .eq('id', id)
      .select()
      .single();
    if (error) throw new InternalServerErrorException(error.message);
    return data as Product;
  }

  /**
   * Elimina un producto.
   */
  async remove(id: string): Promise<void> {
    const client = this.supabaseService.getClient();
    const { error } = await client.from('products').delete().eq('id', id);
    if (error) throw new InternalServerErrorException(error.message);
  }
}
