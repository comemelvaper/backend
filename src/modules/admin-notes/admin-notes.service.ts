import {
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { CreateAdminNoteDto } from './dto/create-admin-note.dto';
import { UpdateAdminNoteDto } from './dto/update-admin-note.dto';

export interface AdminNoteResponse {
  id: string;
  title: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

interface AdminNoteRow {
  id: string;
  title: string;
  content: string;
  created_at: string;
  updated_at: string;
}

const TABLE = 'admin_notes';
const COLUMNS = 'id, title, content, created_at, updated_at';

@Injectable()
export class AdminNotesService {
  private readonly logger = new Logger(AdminNotesService.name);

  constructor(private readonly supabaseService: SupabaseService) {}

  private toResponse(row: AdminNoteRow): AdminNoteResponse {
    return {
      id: row.id,
      title: row.title ?? '',
      content: row.content ?? '',
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  private toDbPayload(
    dto: CreateAdminNoteDto | UpdateAdminNoteDto,
  ): Record<string, unknown> {
    const payload: Record<string, unknown> = {};
    if (dto.title !== undefined) payload.title = dto.title;
    if (dto.content !== undefined) payload.content = dto.content;
    return payload;
  }

  async findAll(): Promise<AdminNoteResponse[]> {
    const client = this.supabaseService.getAdminClient();
    const { data, error } = await client
      .from(TABLE)
      .select(COLUMNS)
      .order('updated_at', { ascending: false })
      .limit(200);

    if (error) {
      this.logger.error(`Error listing admin_notes: ${error.message}`);
      throw new InternalServerErrorException(
        'No se pudieron cargar las notas. Intentá de nuevo.',
      );
    }
    return ((data as AdminNoteRow[] | null) ?? []).map((row) =>
      this.toResponse(row),
    );
  }

  async findOne(id: string): Promise<AdminNoteResponse> {
    const client = this.supabaseService.getAdminClient();
    const { data, error } = await client
      .from(TABLE)
      .select(COLUMNS)
      .eq('id', id)
      .single();

    if (error || !data) {
      throw new NotFoundException('Nota no encontrada');
    }
    return this.toResponse(data as AdminNoteRow);
  }

  async create(dto: CreateAdminNoteDto): Promise<AdminNoteResponse> {
    const client = this.supabaseService.getAdminClient();
    const payload = this.toDbPayload(dto);
    const { data, error } = await client
      .from(TABLE)
      .insert(payload)
      .select(COLUMNS)
      .single();

    if (error || !data) {
      this.logger.error(
        `Error creating admin_note: ${error?.message ?? 'unknown'}`,
      );
      throw new InternalServerErrorException(
        'No se pudo crear la nota. Intentá de nuevo.',
      );
    }
    return this.toResponse(data as AdminNoteRow);
  }

  async update(
    id: string,
    dto: UpdateAdminNoteDto,
  ): Promise<AdminNoteResponse> {
    const client = this.supabaseService.getAdminClient();
    const payload = this.toDbPayload(dto);

    if (Object.keys(payload).length === 0) {
      return this.findOne(id);
    }

    const { data, error } = await client
      .from(TABLE)
      .update(payload)
      .eq('id', id)
      .select(COLUMNS)
      .single();

    if (error || !data) {
      this.logger.error(
        `Error updating admin_note ${id}: ${error?.message ?? 'unknown'}`,
      );
      throw new NotFoundException('Nota no encontrada');
    }
    return this.toResponse(data as AdminNoteRow);
  }

  async remove(id: string): Promise<void> {
    const client = this.supabaseService.getAdminClient();
    const { error } = await client.from(TABLE).delete().eq('id', id);
    if (error) {
      this.logger.error(`Error deleting admin_note ${id}: ${error.message}`);
      throw new InternalServerErrorException(
        'No se pudo eliminar la nota. Intentá de nuevo.',
      );
    }
  }
}
