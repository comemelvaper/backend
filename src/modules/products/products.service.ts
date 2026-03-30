import {
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { SupabaseService } from '../../common/supabase/supabase.service';
import type { DbProduct } from '../../common/interfaces/database.interfaces';
import type { PaginatedResponse } from '../../common/dto/pagination.dto';
import { ProductFilterDto } from './dto/product-filter.dto';

@Injectable()
export class ProductsService {
  constructor(private readonly supabaseService: SupabaseService) {}

  async findAll(): Promise<DbProduct[]> {
    const client = this.supabaseService.getAdminClient();
    const { data, error } = await client
      .from('products')
      .select(
        'id, name, slug, description, price, category, images, stock, created_at, updated_at',
      )
      .order('created_at', { ascending: false });
    if (error) {
      throw new InternalServerErrorException(
        'Error al cargar los productos. Intentá de nuevo.',
      );
    }
    return data as DbProduct[];
  }

  async findAllPaginated(
    filter: ProductFilterDto,
  ): Promise<PaginatedResponse<DbProduct>> {
    const client = this.supabaseService.getAdminClient();
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 20;
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    let query = client
      .from('products')
      .select(
        'id, name, slug, description, price, category, images, stock, created_at, updated_at',
        { count: 'exact' },
      );

    // Aplicar Filtro por Categoría
    if (filter.category && filter.category !== 'all') {
      query = query.eq('category', filter.category);
    }

    // Aplicar Filtro por Búsqueda (nombre o descripción)
    if (filter.search) {
      query = query.or(
        `name.ilike.%${filter.search}%,description.ilike.%${filter.search}%`,
      );
    }

    // Ordenamiento y Rango
    const { data, error, count } = await query
      .order(filter.sortBy ?? 'created_at', {
        ascending: filter.sortOrder === 'asc',
      })
      .range(from, to);

    if (error) {
      throw new InternalServerErrorException(
        'Error al cargar los productos. Intentá de nuevo.',
      );
    }

    const total = count ?? 0;
    return {
      data: data as DbProduct[],
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async findOne(id: string): Promise<DbProduct> {
    const client = this.supabaseService.getAdminClient();
    const { data, error } = await client
      .from('products')
      .select(
        'id, name, slug, description, price, category, images, stock, created_at, updated_at',
      )
      .eq('id', id)
      .maybeSingle();
    if (error) {
      throw new InternalServerErrorException(
        'Error al buscar el producto. Intentá de nuevo.',
      );
    }
    if (!data)
      throw new NotFoundException(
        'El producto que buscás no existe o fue eliminado',
      );
    return data as DbProduct;
  }

  async findBySlug(slug: string): Promise<DbProduct> {
    const client = this.supabaseService.getAdminClient();
    const { data, error } = await client
      .from('products')
      .select(
        'id, name, slug, description, price, category, images, stock, created_at, updated_at',
      )
      .eq('slug', slug)
      .limit(1)
      .maybeSingle();
    if (error) {
      throw new InternalServerErrorException(
        'Error al buscar el producto. Intentá de nuevo.',
      );
    }
    if (!data)
      throw new NotFoundException(
        'El producto que buscás no existe o fue eliminado',
      );
    return data as DbProduct;
  }

  /**
   * Crea un nuevo producto.
   */
  async create(product: Partial<DbProduct>): Promise<DbProduct> {
    if (!product.name) {
      throw new BadRequestException('El nombre del producto es obligatorio');
    }
    // If no slug provided, generate from name
    if (!product.slug) {
      product.slug = this.generateSlug(product.name);
    }
    const client = this.supabaseService.getAdminClient();
    const { data, error } = await client
      .from('products')
      .insert(product)
      .select(
        'id, name, slug, description, price, category, images, stock, created_at, updated_at',
      )
      .single();
    if (error) {
      if (error.code === '23505') {
        throw new BadRequestException(
          'Ya existe un producto con un nombre similar. Usá un nombre diferente.',
        );
      }
      throw new InternalServerErrorException(
        'Error al crear el producto. Intentá de nuevo.',
      );
    }
    return data as DbProduct;
  }

  /**
   * Actualiza un producto existente.
   */
  async update(id: string, product: Partial<DbProduct>): Promise<DbProduct> {
    const client = this.supabaseService.getAdminClient();
    const { data, error } = await client
      .from('products')
      .update(product)
      .eq('id', id)
      .select(
        'id, name, slug, description, price, category, images, stock, created_at, updated_at',
      )
      .maybeSingle();
    if (error) {
      throw new InternalServerErrorException(
        'Error al actualizar el producto. Intentá de nuevo.',
      );
    }
    if (!data)
      throw new NotFoundException(
        'El producto que buscás no existe o fue eliminado',
      );
    return data as DbProduct;
  }

  /**
   * Elimina un producto.
   */
  async remove(id: string): Promise<void> {
    const client = this.supabaseService.getAdminClient();
    const { error } = await client.from('products').delete().eq('id', id);
    if (error) {
      throw new InternalServerErrorException(
        'Error al eliminar el producto. Intentá de nuevo.',
      );
    }
  }

  private generateSlug(name: string): string {
    return name
      .toLowerCase()
      .trim()
      .replace(/\s+/g, '-')
      .replace(/[^a-z0-9-]/g, '');
  }
}
