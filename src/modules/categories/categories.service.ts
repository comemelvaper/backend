import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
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

@Injectable()
export class CategoriesService {
  constructor(private readonly supabaseService: SupabaseService) {}

  private readonly UUID_RE =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  async findAll(): Promise<Category[]> {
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
    return data as Category[];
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
        throw new ConflictException('Ya existe una categoría con ese nombre.');
      }
      throw new InternalServerErrorException(
        'Error al crear la categoría. Intentá de nuevo.',
      );
    }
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
    return data as Category;
  }

  async remove(slug: string): Promise<void> {
    const admin = this.supabaseService.getAdminClient();
    const { error } = await admin.from('categories').delete().eq('slug', slug);
    if (error) {
      if (error.code === '23503') {
        throw new BadRequestException(
          'No se puede eliminar la categoría porque tiene productos asociados. Mové o eliminá los productos primero.',
        );
      }
      throw new InternalServerErrorException(
        'Error al eliminar la categoría. Intentá de nuevo.',
      );
    }
  }
}
