import {
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { CreateWorkEntryDto } from './dto/create-work-entry.dto';
import {
  UpdateWorkEntryDto,
  UpdateWorkEntryItemDto,
} from './dto/update-work-entry.dto';
import { WorkEntryItemDto } from './dto/create-work-entry.dto';
import type { PaginatedResponse } from '../../common/dto/pagination.dto';

export interface WorkEntryItem {
  id: string;
  work_entry_id: string;
  product_id: string | null;
  product_name: string;
  customization: string | null;
  quantity_ordered: number;
  quantity_completed: number;
  unit_price: number;
  notes: string | null;
  created_at: string;
}

export interface WorkEntry {
  id: string;
  client_name: string;
  client_email: string | null;
  client_phone: string | null;
  is_registered: boolean;
  registered_user_id: string | null;
  title: string | null;
  description: string | null;
  materials_needed: string | null;
  materials_arrived: boolean;
  materials_cost: number;
  total_price: number;
  amount_paid: number;
  amount_remaining: number;
  is_paid: boolean;
  payment_method: string | null;
  payment_date: string | null;
  delivery_method: string | null;
  delivery_date: string | null;
  tracking_number: string | null;
  is_delivered: boolean;
  priority: string;
  status: string;
  is_completed: boolean;
  completed_at: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  work_entry_items?: WorkEntryItem[];
}

@Injectable()
export class WorkTrackerService {
  private readonly logger = new Logger(WorkTrackerService.name);

  constructor(private readonly supabaseService: SupabaseService) {}

  async findAll(
    page = 1,
    limit = 20,
    search?: string,
    showCompleted?: boolean,
  ): Promise<PaginatedResponse<WorkEntry>> {
    const client = this.supabaseService.getAdminClient();
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    let countQuery = client
      .from('work_entries')
      .select('id', { count: 'exact', head: true });

    let dataQuery = client
      .from('work_entries')
      .select('*, work_entry_items(*)');

    if (search) {
      countQuery = countQuery.ilike('client_name', `%${search}%`);
      dataQuery = dataQuery.ilike('client_name', `%${search}%`);
    }

    if (showCompleted !== undefined) {
      countQuery = countQuery.eq('is_completed', showCompleted);
      dataQuery = dataQuery.eq('is_completed', showCompleted);
    }

    const { count } = await countQuery;

    const { data, error } = await dataQuery
      .order('is_completed', { ascending: true })
      .order('created_at', { ascending: false })
      .range(from, to);

    if (error) {
      this.logger.error(`Error listing work entries: ${error.message}`);
      throw new InternalServerErrorException(
        'Error al cargar los registros de trabajo.',
      );
    }

    const total = count ?? 0;
    return {
      data: (data as unknown as WorkEntry[]) ?? [],
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async findOne(id: string): Promise<WorkEntry> {
    const client = this.supabaseService.getAdminClient();

    const { data, error } = await client
      .from('work_entries')
      .select('*, work_entry_items(*)')
      .eq('id', id)
      .single();

    if (error || !data) {
      throw new NotFoundException('No se encontro el registro de trabajo.');
    }

    return data as unknown as WorkEntry;
  }

  async create(dto: CreateWorkEntryDto): Promise<WorkEntry> {
    const client = this.supabaseService.getAdminClient();

    const { data: entry, error: entryError } = await client
      .from('work_entries')
      .insert({
        client_name: dto.client_name,
        client_email: dto.client_email ?? null,
        client_phone: dto.client_phone ?? null,
        is_registered: dto.is_registered,
        registered_user_id: dto.registered_user_id ?? null,
        title: dto.title ?? null,
        description: dto.description ?? null,
        materials_needed: dto.materials_needed ?? null,
        materials_arrived: dto.materials_arrived ?? false,
        materials_cost: dto.materials_cost ?? 0,
        total_price: dto.total_price ?? 0,
        amount_paid: dto.amount_paid ?? 0,
        is_paid: dto.is_paid ?? false,
        payment_method: dto.payment_method ?? null,
        delivery_method: dto.delivery_method ?? null,
        delivery_date: dto.delivery_date ?? null,
        priority: dto.priority ?? 'normal',
        status: dto.status ?? 'pending',
        notes: dto.notes ?? null,
      })
      .select()
      .single();

    if (entryError || !entry) {
      this.logger.error(`Error creating work entry: ${entryError?.message}`);
      throw new InternalServerErrorException(
        'No se pudo crear el registro de trabajo.',
      );
    }

    const typedEntry = entry as unknown as WorkEntry;

    if (dto.items.length > 0) {
      const items = dto.items.map((item) => ({
        work_entry_id: typedEntry.id,
        product_id: item.product_id ?? null,
        product_name: item.product_name,
        customization: item.customization ?? null,
        quantity_ordered: item.quantity_ordered,
        quantity_completed: 0,
        unit_price: item.unit_price ?? 0,
        notes: item.notes ?? null,
      }));

      const { error: itemsError } = await client
        .from('work_entry_items')
        .insert(items);

      if (itemsError) {
        this.logger.error(
          `Error creating work entry items: ${itemsError.message}`,
        );
      }
    }

    return this.findOne(typedEntry.id);
  }

  async update(id: string, dto: UpdateWorkEntryDto): Promise<WorkEntry> {
    const client = this.supabaseService.getAdminClient();

    const updateData: Record<string, unknown> = {};
    if (dto.client_name !== undefined)
      updateData['client_name'] = dto.client_name;
    if (dto.client_email !== undefined)
      updateData['client_email'] = dto.client_email;
    if (dto.client_phone !== undefined)
      updateData['client_phone'] = dto.client_phone;
    if (dto.is_registered !== undefined)
      updateData['is_registered'] = dto.is_registered;
    if (dto.registered_user_id !== undefined)
      updateData['registered_user_id'] = dto.registered_user_id;
    if (dto.title !== undefined) updateData['title'] = dto.title;
    if (dto.description !== undefined)
      updateData['description'] = dto.description;
    if (dto.materials_needed !== undefined)
      updateData['materials_needed'] = dto.materials_needed;
    if (dto.materials_arrived !== undefined)
      updateData['materials_arrived'] = dto.materials_arrived;
    if (dto.materials_cost !== undefined)
      updateData['materials_cost'] = dto.materials_cost;
    if (dto.total_price !== undefined)
      updateData['total_price'] = dto.total_price;
    if (dto.amount_paid !== undefined)
      updateData['amount_paid'] = dto.amount_paid;
    if (dto.is_paid !== undefined) updateData['is_paid'] = dto.is_paid;
    if (dto.payment_method !== undefined)
      updateData['payment_method'] = dto.payment_method;
    if (dto.payment_date !== undefined)
      updateData['payment_date'] = dto.payment_date;
    if (dto.delivery_method !== undefined)
      updateData['delivery_method'] = dto.delivery_method;
    if (dto.delivery_date !== undefined)
      updateData['delivery_date'] = dto.delivery_date;
    if (dto.tracking_number !== undefined)
      updateData['tracking_number'] = dto.tracking_number;
    if (dto.is_delivered !== undefined)
      updateData['is_delivered'] = dto.is_delivered;
    if (dto.priority !== undefined) updateData['priority'] = dto.priority;
    if (dto.status !== undefined) updateData['status'] = dto.status;
    if (dto.notes !== undefined) updateData['notes'] = dto.notes;

    if (dto.is_completed !== undefined) {
      updateData['is_completed'] = dto.is_completed;
      updateData['completed_at'] = dto.is_completed
        ? new Date().toISOString()
        : null;
    }

    const { error } = await client
      .from('work_entries')
      .update(updateData)
      .eq('id', id);

    if (error) {
      this.logger.error(`Error updating work entry: ${error.message}`);
      throw new InternalServerErrorException(
        'No se pudo actualizar el registro de trabajo.',
      );
    }

    return this.findOne(id);
  }

  async remove(id: string): Promise<void> {
    const client = this.supabaseService.getAdminClient();

    const { error } = await client.from('work_entries').delete().eq('id', id);

    if (error) {
      this.logger.error(`Error deleting work entry: ${error.message}`);
      throw new InternalServerErrorException(
        'No se pudo eliminar el registro de trabajo.',
      );
    }
  }

  async addItem(
    entryId: string,
    item: WorkEntryItemDto,
  ): Promise<WorkEntryItem> {
    const client = this.supabaseService.getAdminClient();

    // Verify entry exists
    await this.findOne(entryId);

    const { data, error } = await client
      .from('work_entry_items')
      .insert({
        work_entry_id: entryId,
        product_id: item.product_id ?? null,
        product_name: item.product_name,
        customization: item.customization ?? null,
        quantity_ordered: item.quantity_ordered,
        quantity_completed: 0,
        unit_price: item.unit_price ?? 0,
        notes: item.notes ?? null,
      })
      .select()
      .single();

    if (error || !data) {
      this.logger.error(`Error adding work entry item: ${error?.message}`);
      throw new InternalServerErrorException(
        'No se pudo agregar el producto al registro.',
      );
    }

    return data as unknown as WorkEntryItem;
  }

  async updateItem(
    itemId: string,
    dto: UpdateWorkEntryItemDto,
  ): Promise<WorkEntryItem> {
    const client = this.supabaseService.getAdminClient();

    const updateData: Record<string, unknown> = {};
    if (dto.quantity_completed !== undefined)
      updateData['quantity_completed'] = dto.quantity_completed;
    if (dto.quantity_ordered !== undefined)
      updateData['quantity_ordered'] = dto.quantity_ordered;
    if (dto.unit_price !== undefined) updateData['unit_price'] = dto.unit_price;
    if (dto.customization !== undefined)
      updateData['customization'] = dto.customization;
    if (dto.notes !== undefined) updateData['notes'] = dto.notes;

    const { data, error } = await client
      .from('work_entry_items')
      .update(updateData)
      .eq('id', itemId)
      .select()
      .single();

    if (error || !data) {
      this.logger.error(`Error updating work entry item: ${error?.message}`);
      throw new InternalServerErrorException(
        'No se pudo actualizar el item del registro.',
      );
    }

    return data as unknown as WorkEntryItem;
  }

  async removeItem(itemId: string): Promise<void> {
    const client = this.supabaseService.getAdminClient();

    const { error } = await client
      .from('work_entry_items')
      .delete()
      .eq('id', itemId);

    if (error) {
      this.logger.error(`Error deleting work entry item: ${error.message}`);
      throw new InternalServerErrorException(
        'No se pudo eliminar el item del registro.',
      );
    }
  }
}
