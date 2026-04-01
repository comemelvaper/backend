import { Injectable } from '@nestjs/common';
import { Subject } from 'rxjs';
import type { PaginatedResponse } from '../../common/dto/pagination.dto';
import { ImportCompaniesDto, LaunchCampaignDto } from './dto/outreach.dto';
import type { OutreachFilterDto } from './dto/outreach-filter.dto';
import { OutreachCompaniesService } from './outreach-companies.service';
import { OutreachCampaignService } from './outreach-campaign.service';

// ---------- Public interfaces (re-exported for controller) ----------

export interface OutreachCompany {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  website: string | null;
  city: string | null;
  province: string | null;
  sector: string | null;
  description: string | null;
  status: string;
  notes: string | null;
  created_at: string;
}

export interface OutreachCampaign {
  id: string;
  name: string;
  subject: string;
  status: string;
  total_companies: number;
  sent_count: number;
  failed_count: number;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
}

export interface CampaignLogEvent {
  campaignId: string;
  level: 'info' | 'success' | 'error' | 'warning';
  message: string;
  companyName?: string;
  timestamp: string;
}

/**
 * Orchestrator — delegates to OutreachCompaniesService and OutreachCampaignService.
 * Keeps the public API stable so the controller doesn't need changes.
 */
@Injectable()
export class OutreachService {
  constructor(
    private readonly companies: OutreachCompaniesService,
    private readonly campaigns: OutreachCampaignService,
  ) {}

  // ─── Companies ───────────────────────────────────────────────────────────

  getCompanies(
    filter: OutreachFilterDto = {},
  ): Promise<PaginatedResponse<OutreachCompany>> {
    return this.companies.getCompanies(filter);
  }

  importCompanies(dto: ImportCompaniesDto): Promise<{ imported: number }> {
    return this.companies.importCompanies(dto);
  }

  deleteCompany(id: string): Promise<void> {
    return this.companies.deleteCompany(id);
  }

  // ─── Campaigns ───────────────────────────────────────────────────────────

  getCampaigns(
    filter: OutreachFilterDto = {},
  ): Promise<PaginatedResponse<OutreachCampaign>> {
    return this.campaigns.getCampaigns(filter);
  }

  getCampaignLogs(campaignId: string): Promise<CampaignLogEvent[]> {
    return this.campaigns.getCampaignLogs(campaignId);
  }

  getOrCreateStream(campaignId: string): Subject<CampaignLogEvent> {
    return this.campaigns.getOrCreateStream(campaignId);
  }

  launchCampaign(dto: LaunchCampaignDto): Promise<OutreachCampaign> {
    return this.campaigns.launchCampaign(dto);
  }
}
