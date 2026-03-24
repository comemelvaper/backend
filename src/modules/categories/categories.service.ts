import { Injectable, InternalServerErrorException } from '@nestjs/common';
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

  async findAll(): Promise<Category[]> {
    const client = this.supabaseService.getClient();
    const { data, error } = await client
      .from('categories')
      .select(CATEGORY_COLUMNS)
      .order('name', { ascending: true });
    if (error) throw new InternalServerErrorException(error.message);
    return data as Category[];
  }

  async findOne(slug: string): Promise<Category> {
    const client = this.supabaseService.getClient();
    const { data, error } = await client
      .from('categories')
      .select(CATEGORY_COLUMNS)
      .eq('slug', slug)
      .single();
    if (error) throw new InternalServerErrorException(error.message);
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

    const client = this.supabaseService.getClient();
    const { data, error } = await client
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
    if (error) throw new InternalServerErrorException(error.message);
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
    const client = this.supabaseService.getClient();
    const dataToUpdate: Partial<Category> = { ...updateData };

    if (updateData.name) {
      dataToUpdate.slug = updateData.name
        .toLowerCase()
        .trim()
        .replace(/\s+/g, '-')
        .replace(/[^a-z0-9-]/g, '');
    }

    const { data, error } = await client
      .from('categories')
      .update(dataToUpdate)
      .eq('id', id)
      .select(CATEGORY_COLUMNS)
      .single();
    if (error) throw new InternalServerErrorException(error.message);
    return data as Category;
  }

  async remove(slug: string): Promise<void> {
    const client = this.supabaseService.getClient();
    const { error } = await client.from('categories').delete().eq('slug', slug);
    if (error) throw new InternalServerErrorException(error.message);
  }
}
