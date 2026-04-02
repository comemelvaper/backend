import {
  ConflictException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import type { Cache } from 'cache-manager';
import { SupabaseService } from '../../common/supabase/supabase.service';

export interface Category {
  id: string;
  name: string;
  slug: string;
  description?: string;
  image_url?: string;
  background_image_url?: string;
  created_at: string;
}

const CATEGORY_COLUMNS =
  'id, name, slug, description, image_url, background_image_url, created_at';

const CACHE_KEY_ALL = 'categories:all';

@Injectable()
export class CategoriesService {
  private readonly logger = new Logger(CategoriesService.name);

  constructor(
    private readonly supabaseService: SupabaseService,
    @Inject(CACHE_MANAGER) private readonly cacheManager: Cache,
  ) {}

  private readonly UUID_RE =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  async findAll(): Promise<Category[]> {
    const cached = await this.cacheManager.get<Category[]>(CACHE_KEY_ALL);
    if (cached) return cached;

    const client = this.supabaseService.getAdminClient();
    const { data, error } = await client
      .from('categories')
      .select(CATEGORY_COLUMNS)
      .order('name', { ascending: true });
    if (error) {
      throw new InternalServerErrorException(
        'Error al cargar las categorías. Intentá de nuevo.',
      );
    }
    const result = data as Category[];
    await this.cacheManager.set(CACHE_KEY_ALL, result, 86_400_000); // 24h
    return result;
  }

  async findOne(slugOrId: string): Promise<Category> {
    const client = this.supabaseService.getAdminClient();
    const isUuid = this.UUID_RE.test(slugOrId);
    const { data, error } = await client
      .from('categories')
      .select(CATEGORY_COLUMNS)
      .eq(isUuid ? 'id' : 'slug', slugOrId)
      .maybeSingle();
    if (error) {
      throw new InternalServerErrorException(
        'Error al buscar la categoría. Intentá de nuevo.',
      );
    }
    if (!data) throw new NotFoundException('La categoría no existe');
    return data as Category;
  }

  async create(
    name: string,
    background_image_url?: string,
    description?: string,
    image_url?: string,
  ): Promise<Category> {
    const slug = name
      .toLowerCase()
      .trim()
      .replace(/\s+/g, '-')
      .replace(/[^a-z0-9-]/g, '');

    const admin = this.supabaseService.getAdminClient();
    const { data, error } = await admin
      .from('categories')
      .insert({
        name: name.trim(),
        slug,
        background_image_url,
        description,
        image_url,
      })
      .select(CATEGORY_COLUMNS)
      .single();
    if (error) {
      if (error.code === '23505') {
        this.logger.log(
          `Duplicate category creation attempt: "${name.trim()}"`,
        );
        throw new ConflictException(
          `Ya existe una categoría con el nombre '${name.trim()}'`,
        );
      }
      throw new InternalServerErrorException(
        'Error al crear la categoría. Intentá de nuevo.',
      );
    }
    await this.cacheManager.del(CACHE_KEY_ALL);
    return data as Category;
  }

  async update(
    id: string,
    updateData: Partial<
      Pick<
        Category,
        'name' | 'background_image_url' | 'description' | 'image_url'
      >
    >,
  ): Promise<Category> {
    const admin = this.supabaseService.getAdminClient();
    const dataToUpdate: Partial<Category> = { ...updateData };

    if (updateData.name) {
      dataToUpdate.slug = updateData.name
        .toLowerCase()
        .trim()
        .replace(/\s+/g, '-')
        .replace(/[^a-z0-9-]/g, '');
    }

    const { data, error } = await admin
      .from('categories')
      .update(dataToUpdate)
      .eq('id', id)
      .select(CATEGORY_COLUMNS)
      .maybeSingle();
    if (error) {
      throw new InternalServerErrorException(
        'Error al actualizar la categoría. Intentá de nuevo.',
      );
    }
    if (!data) throw new NotFoundException('La categoría no existe');
    await this.cacheManager.del(CACHE_KEY_ALL);
    return data as Category;
  }

  async remove(slug: string): Promise<void> {
    const admin = this.supabaseService.getAdminClient();

    // First check if category has products
    const { data: category } = await admin
      .from('categories')
      .select('id, name')
      .eq('slug', slug)
      .maybeSingle();

    if (category) {
      const { count } = await admin
        .from('products')
        .select('id', { count: 'exact', head: true })
        .eq('category', slug);

      if (count && count > 0) {
        throw new ConflictException(
          `La categoría '${category.name}' tiene ${count} productos asociados. Desvinculá los productos antes de eliminarla`,
        );
      }
    }

    const { error } = await admin.from('categories').delete().eq('slug', slug);
    if (error) {
      if (error.code === '23503') {
        throw new ConflictException(
          'No se puede eliminar la categoría porque tiene productos asociados. Desvinculá los productos antes de eliminarla',
        );
      }
      throw new InternalServerErrorException(
        'Error al eliminar la categoría. Intentá de nuevo.',
      );
    }
    await this.cacheManager.del(CACHE_KEY_ALL);
  }

  async unlinkProducts(id: string): Promise<{ unlinked: number }> {
    const admin = this.supabaseService.getAdminClient();

    // Get category slug by id
    const { data: category } = await admin
      .from('categories')
      .select('id, slug, name')
      .eq('id', id)
      .maybeSingle();

    if (!category) {
      throw new NotFoundException('La categoría no existe');
    }

    // Count products in this category
    const { count } = await admin
      .from('products')
      .select('id', { count: 'exact', head: true })
      .eq('category', category.slug);

    if (!count || count === 0) {
      return { unlinked: 0 };
    }

    // Unlink all products from this category
    const { error } = await admin
      .from('products')
      .update({ category: null })
      .eq('category', category.slug);

    if (error) {
      this.logger.error(
        `Error unlinking products from category ${id}: ${error.message}`,
      );
      throw new InternalServerErrorException(
        'Error al desvincular los productos de la categoría',
      );
    }

    this.logger.log(
      `Unlinked ${count} products from category "${category.name}"`,
    );
    return { unlinked: count };
  }
}
