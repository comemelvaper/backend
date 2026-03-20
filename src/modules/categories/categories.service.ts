import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { SupabaseService } from '../../common/supabase/supabase.service';

export interface Category {
  id: string;
  name: string;
  slug: string;
  created_at: string;
}

@Injectable()
export class CategoriesService {
  constructor(private readonly supabaseService: SupabaseService) {}

  async findAll(): Promise<Category[]> {
    const client = this.supabaseService.getClient();
    const { data, error } = await client
      .from('categories')
      .select('*')
      .order('name', { ascending: true });
    if (error) throw new InternalServerErrorException(error.message);
    return data as Category[];
  }

  async create(name: string): Promise<Category> {
    const slug = name
      .toLowerCase()
      .trim()
      .replace(/\s+/g, '-')
      .replace(/[^a-z0-9-]/g, '');

    const client = this.supabaseService.getClient();
    const { data, error } = await client
      .from('categories')
      .insert({ name: name.trim(), slug })
      .select()
      .single();
    if (error) throw new InternalServerErrorException(error.message);
    return data as Category;
  }

  async remove(slug: string): Promise<void> {
    const client = this.supabaseService.getClient();
    const { error } = await client
      .from('categories')
      .delete()
      .eq('slug', slug);
    if (error) throw new InternalServerErrorException(error.message);
  }
}
