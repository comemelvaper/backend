import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { SupabaseService } from '../../common/supabase/supabase.service';
import type { Product } from './entities/product.entity';
import type { PaginatedResponse } from '../../common/dto/pagination.dto';
import { ProductFilterDto } from './dto/product-filter.dto';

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

  async findAllPaginated(
    filter: ProductFilterDto,
  ): Promise<PaginatedResponse<Product>> {
    const client = this.supabaseService.getClient();
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 20;
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    let query = client
      .from('products')
      .select('*', { count: 'exact' });

    // Aplicar Filtro por Categoría
    if (filter.category && filter.category !== 'all') {
      query = query.eq('category', filter.category);
    }

    // Aplicar Filtro por Búsqueda (nombre o descripción)
    if (filter.search) {
      query = query.or(`name.ilike.%${filter.search}%,description.ilike.%${filter.search}%`);
    }

    // Ordenamiento y Rango
    const { data, error, count } = await query
      .order(filter.sortBy ?? 'created_at', {
        ascending: filter.sortOrder === 'asc',
      })
      .range(from, to);

    if (error) throw new InternalServerErrorException(error.message);

    const total = count ?? 0;
    return {
      data: data as Product[],
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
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
    const slug = product.name
      ?.toLowerCase()
      .trim()
      .replace(/\s+/g, '-')
      .replace(/[^a-z0-9-]/g, '');

    const client = this.supabaseService.getClient();
    const { data, error } = await client
      .from('products')
      .insert({ ...product, slug })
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
