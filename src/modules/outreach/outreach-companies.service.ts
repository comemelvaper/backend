import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { SupabaseService } from '../../common/supabase/supabase.service';
import type { PaginatedResponse } from '../../common/dto/pagination.dto';
import { ImportCompaniesDto } from './dto/outreach.dto';
import type { OutreachFilterDto } from './dto/outreach-filter.dto';
import type { OutreachCompany } from './outreach.service';

@Injectable()
export class OutreachCompaniesService {
  constructor(
    @InjectPinoLogger(OutreachCompaniesService.name)
    private readonly logger: PinoLogger,
    private readonly supabase: SupabaseService,
  ) {}

  async getCompanies(filter: OutreachFilterDto = {}): Promise<PaginatedResponse<OutreachCompany>> {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 20;
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    let query = this.supabase
      .getAdminClient()
      .from('outreach_companies')
      .select(
        'id, name, email, phone, website, city, province, sector, description, status, notes, created_at',
        { count: 'exact' },
      );

    if (filter.status) {
      query = query.eq('status', filter.status);
    }

    if (filter.search) {
      query = query.or(
        `name.ilike.%${filter.search}%,email.ilike.%${filter.search}%,sector.ilike.%${filter.search}%`,
      );
    }

    const { data, error, count } = await query
      .order(filter.sortBy ?? 'created_at', {
        ascending: filter.sortOrder === 'asc',
      })
      .range(from, to);

    if (error) throw new InternalServerErrorException(error.message);

    const total = count ?? 0;
    return {
      data: (data ?? []) as OutreachCompany[],
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async importCompanies(dto: ImportCompaniesDto): Promise<{ imported: number }> {
    if (!dto.companies.length) return { imported: 0 };

    const { data, error } = await this.supabase
      .getAdminClient()
      .from('outreach_companies')
      .insert(dto.companies)
      .select('id');

    if (error) throw new InternalServerErrorException(error.message);
    return { imported: data?.length ?? 0 };
  }

  async deleteCompany(id: string): Promise<void> {
    const { error } = await this.supabase
      .getAdminClient()
      .from('outreach_companies')
      .delete()
      .eq('id', id);

    if (error) throw new InternalServerErrorException(error.message);
  }

  async isDuplicateCompany(name: string, email: string | null): Promise<boolean> {
    const admin = this.supabase.getAdminClient();

    if (email) {
      const { data } = await admin
        .from('outreach_companies')
        .select('id')
        .eq('email', email)
        .limit(1);
      if (data?.length) return true;
    }

    const { data } = await admin
      .from('outreach_companies')
      .select('id')
      .ilike('name', name)
      .limit(1);
    return !!data?.length;
  }

  async insertScrapedCompany(
    company: Omit<OutreachCompany, 'id' | 'status' | 'notes' | 'created_at'>,
  ): Promise<void> {
    await this.supabase
      .getAdminClient()
      .from('outreach_companies')
      .insert({ ...company, status: 'pending' });

    this.logger.info(`Scraped new company: ${company.name} (${company.email ?? 'no email'})`);
  }
}
