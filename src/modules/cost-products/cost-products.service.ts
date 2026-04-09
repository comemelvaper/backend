import {
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { CreateCostProductDto } from './dto/create-cost-product.dto';
import { UpdateCostProductDto } from './dto/update-cost-product.dto';

export interface CostProductMaterial {
  id: string;
  name: string;
  cost: number;
  qty: number;
}

export interface CostProductResponse {
  id: string;
  name: string;
  unidadBase: number;
  folios: number;
  tintas: number;
  maquinas: number;
  materials: CostProductMaterial[];
  pvp: number | null;
  createdAt: string;
  updatedAt: string;
}

interface CostProductRow {
  id: string;
  name: string;
  unidad_base: number;
  folios: number;
  tintas: number;
  maquinas: number;
  materials: CostProductMaterial[];
  pvp: number | null;
  created_at: string;
  updated_at: string;
}

const TABLE = 'cost_products';
const COLUMNS =
  'id, name, unidad_base, folios, tintas, maquinas, materials, pvp, created_at, updated_at';

@Injectable()
export class CostProductsService {
  private readonly logger = new Logger(CostProductsService.name);

  constructor(private readonly supabaseService: SupabaseService) {}

  private toResponse(row: CostProductRow): CostProductResponse {
    return {
      id: row.id,
      name: row.name,
      unidadBase: Number(row.unidad_base ?? 0),
      folios: Number(row.folios ?? 0),
      tintas: Number(row.tintas ?? 0),
      maquinas: Number(row.maquinas ?? 0),
      materials: Array.isArray(row.materials) ? row.materials : [],
      pvp: row.pvp === null || row.pvp === undefined ? null : Number(row.pvp),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  private toDbPayload(
    dto: CreateCostProductDto | UpdateCostProductDto,
  ): Record<string, unknown> {
    const payload: Record<string, unknown> = {};
    if (dto.name !== undefined) payload.name = dto.name;
    if (dto.unidadBase !== undefined) payload.unidad_base = dto.unidadBase;
    if (dto.folios !== undefined) payload.folios = dto.folios;
    if (dto.tintas !== undefined) payload.tintas = dto.tintas;
    if (dto.maquinas !== undefined) payload.maquinas = dto.maquinas;
    if (dto.materials !== undefined) payload.materials = dto.materials;
    if (dto.pvp !== undefined) payload.pvp = dto.pvp;
    return payload;
  }

  async findAll(): Promise<CostProductResponse[]> {
    const client = this.supabaseService.getAdminClient();
    const { data, error } = await client
      .from(TABLE)
      .select(COLUMNS)
      .order('created_at', { ascending: false });

    if (error) {
      this.logger.error(`Error listing cost_products: ${error.message}`);
      throw new InternalServerErrorException(
        'No se pudieron cargar los productos. Intentá de nuevo.',
      );
    }

    return (data as CostProductRow[] | null ?? []).map((row) =>
      this.toResponse(row),
    );
  }

  async findOne(id: string): Promise<CostProductResponse> {
    const client = this.supabaseService.getAdminClient();
    const { data, error } = await client
      .from(TABLE)
      .select(COLUMNS)
      .eq('id', id)
      .single();

    if (error || !data) {
      throw new NotFoundException('Producto no encontrado');
    }
    return this.toResponse(data as CostProductRow);
  }

  async create(dto: CreateCostProductDto): Promise<CostProductResponse> {
    const client = this.supabaseService.getAdminClient();
    const { data, error } = await client
      .from(TABLE)
      .insert(this.toDbPayload(dto))
      .select(COLUMNS)
      .single();

    if (error || !data) {
      this.logger.error(
        `Error creating cost_product: ${error?.message ?? 'unknown'}`,
      );
      throw new InternalServerErrorException(
        'No se pudo crear el producto. Intentá de nuevo.',
      );
    }
    return this.toResponse(data as CostProductRow);
  }

  async update(
    id: string,
    dto: UpdateCostProductDto,
  ): Promise<CostProductResponse> {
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
        `Error updating cost_product ${id}: ${error?.message ?? 'unknown'}`,
      );
      throw new NotFoundException('Producto no encontrado');
    }
    return this.toResponse(data as CostProductRow);
  }

  async remove(id: string): Promise<void> {
    const client = this.supabaseService.getAdminClient();
    const { error } = await client.from(TABLE).delete().eq('id', id);
    if (error) {
      this.logger.error(
        `Error deleting cost_product ${id}: ${error.message}`,
      );
      throw new InternalServerErrorException(
        'No se pudo eliminar el producto. Intentá de nuevo.',
      );
    }
  }
}
