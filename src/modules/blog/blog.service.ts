import {
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { SupabaseService } from '../../common/supabase/supabase.service';
import type { DbBlogPost } from '../../common/interfaces/database.interfaces';
import type {
  PaginationDto,
  PaginatedResponse,
} from '../../common/dto/pagination.dto';

@Injectable()
export class BlogService {
  private readonly logger = new Logger(BlogService.name);

  constructor(private readonly supabaseService: SupabaseService) {}

  private readonly SELECT_FIELDS =
    'id, title, slug, excerpt, content, cover_image_url, author_id, published, published_at, tags, created_at, updated_at';

  /**
   * Public: paginated, published posts only.
   */
  async findPublished(
    pagination: PaginationDto,
  ): Promise<PaginatedResponse<DbBlogPost>> {
    const client = this.supabaseService.getAdminClient();
    const page = pagination.page ?? 1;
    const limit = pagination.limit ?? 20;
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    const { count } = await client
      .from('blog_posts')
      .select('id', { count: 'exact', head: true })
      .eq('published', true);

    const { data, error } = await client
      .from('blog_posts')
      .select(this.SELECT_FIELDS)
      .eq('published', true)
      .order('published_at', { ascending: false })
      .range(from, to);

    if (error) {
      this.logger.error(`Error fetching blog posts: ${error.message}`);
      throw new InternalServerErrorException(
        'Error al cargar los artículos. Intentá de nuevo.',
      );
    }

    const total = count ?? 0;
    return {
      data: (data ?? []) as DbBlogPost[],
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  /**
   * Public: single post by slug.
   */
  async findBySlug(slug: string): Promise<DbBlogPost> {
    const client = this.supabaseService.getAdminClient();
    const { data, error } = await client
      .from('blog_posts')
      .select(this.SELECT_FIELDS)
      .eq('slug', slug)
      .eq('published', true)
      .maybeSingle();

    if (error) {
      this.logger.error(`Error fetching blog post: ${error.message}`);
      throw new InternalServerErrorException(
        'Error al cargar el artículo. Intentá de nuevo.',
      );
    }
    if (!data)
      throw new NotFoundException('El artículo no existe o no está publicado');
    return data as DbBlogPost;
  }

  /**
   * Admin: all posts including drafts, paginated.
   */
  async findAll(
    pagination: PaginationDto,
  ): Promise<PaginatedResponse<DbBlogPost>> {
    const client = this.supabaseService.getAdminClient();
    const page = pagination.page ?? 1;
    const limit = pagination.limit ?? 20;
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    const { count } = await client
      .from('blog_posts')
      .select('id', { count: 'exact', head: true });

    const { data, error } = await client
      .from('blog_posts')
      .select(this.SELECT_FIELDS)
      .order('created_at', { ascending: false })
      .range(from, to);

    if (error) {
      this.logger.error(`Error fetching blog posts: ${error.message}`);
      throw new InternalServerErrorException(
        'Error al cargar los artículos. Intentá de nuevo.',
      );
    }

    const total = count ?? 0;
    return {
      data: (data ?? []) as DbBlogPost[],
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  /**
   * Admin: create a blog post.
   */
  async create(
    post: Partial<DbBlogPost>,
    authorId: string,
  ): Promise<DbBlogPost> {
    if (!post.title) {
      throw new BadRequestException('El título del artículo es obligatorio');
    }
    if (!post.content) {
      throw new BadRequestException('El contenido del artículo es obligatorio');
    }
    if (!post.slug) {
      post.slug = this.generateSlug(post.title);
    }

    const client = this.supabaseService.getAdminClient();
    const { data, error } = await client
      .from('blog_posts')
      .insert({
        title: post.title,
        slug: post.slug,
        excerpt: post.excerpt ?? null,
        content: post.content,
        cover_image_url: post.cover_image_url ?? null,
        author_id: authorId,
        published: post.published ?? false,
        published_at: post.published ? new Date().toISOString() : null,
        tags: post.tags ?? [],
      })
      .select(this.SELECT_FIELDS)
      .single();

    if (error) {
      if (error.code === '23505') {
        throw new BadRequestException(
          'Ya existe un artículo con un slug similar. Usá un título diferente.',
        );
      }
      this.logger.error(`Error creating blog post: ${error.message}`);
      throw new InternalServerErrorException(
        'Error al crear el artículo. Intentá de nuevo.',
      );
    }
    return data as DbBlogPost;
  }

  /**
   * Admin: update a blog post.
   */
  async update(id: string, post: Partial<DbBlogPost>): Promise<DbBlogPost> {
    const client = this.supabaseService.getAdminClient();

    const updateData: Record<string, unknown> = { ...post };
    // If publishing for the first time, set published_at
    if (post.published) {
      const { data: existing } = await client
        .from('blog_posts')
        .select('published_at')
        .eq('id', id)
        .single();
      if (existing && !existing.published_at) {
        updateData.published_at = new Date().toISOString();
      }
    }

    const { data, error } = await client
      .from('blog_posts')
      .update(updateData)
      .eq('id', id)
      .select(this.SELECT_FIELDS)
      .maybeSingle();

    if (error) {
      this.logger.error(`Error updating blog post: ${error.message}`);
      throw new InternalServerErrorException(
        'Error al actualizar el artículo. Intentá de nuevo.',
      );
    }
    if (!data)
      throw new NotFoundException('El artículo no existe o fue eliminado');
    return data as DbBlogPost;
  }

  /**
   * Admin: delete a blog post.
   */
  async remove(id: string): Promise<void> {
    const client = this.supabaseService.getAdminClient();
    const { error } = await client.from('blog_posts').delete().eq('id', id);
    if (error) {
      this.logger.error(`Error deleting blog post: ${error.message}`);
      throw new InternalServerErrorException(
        'Error al eliminar el artículo. Intentá de nuevo.',
      );
    }
  }

  private generateSlug(title: string): string {
    return title
      .toLowerCase()
      .trim()
      .replace(/\s+/g, '-')
      .replace(/[^a-z0-9-]/g, '');
  }
}
