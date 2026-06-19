import { Injectable, InternalServerErrorException, NotFoundException } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { SupabaseService } from '../../common/supabase/supabase.service';
import {
  DbProfile,
  DbDesignProposal,
  DbDesignPreferences,
} from '../../common/interfaces/database.interfaces';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { CreateProposalDto } from './dto/create-proposal.dto';
import { UpdateDesignPreferencesDto } from './dto/update-design-preferences.dto';

export type SafeProfile = Omit<DbProfile, 'totp_secret' | 'backup_codes'>;

/** Explicit columns for profile queries — never expose totp_secret or backup_codes */
const SAFE_PROFILE_COLUMNS =
  'id, full_name, email, phone, address, role, two_factor_enabled, design_preferences, created_at, updated_at';

const PROPOSAL_COLUMNS =
  'id, user_id, title, description, status, design_file_url, budget_url, admin_pdf_url, client_pdf_url, final_price, admin_notes, proposed_details, phone, guest_email, guest_name, images_urls, response_deadline, accepted_at, rejected_at, rejection_reason, product_id, type, created_at, updated_at';

@Injectable()
export class ProfilesService {
  constructor(
    @InjectPinoLogger(ProfilesService.name)
    private readonly logger: PinoLogger,
    private readonly supabase: SupabaseService,
  ) {}

  async getProfile(userId: string): Promise<SafeProfile> {
    const { data, error } = await this.supabase
      .getAdminClient()
      .from('profiles')
      .select(SAFE_PROFILE_COLUMNS)
      .eq('id', userId)
      .single();

    if (error) {
      this.logger.error(`Error fetching profile for user ${userId}: ${error.message}`);
      throw new NotFoundException('Perfil no encontrado');
    }

    // Data already excludes totp_secret/backup_codes via explicit columns
    return data as unknown as SafeProfile;
  }

  async updateProfile(userId: string, dto: UpdateProfileDto): Promise<SafeProfile> {
    const { data, error } = await this.supabase
      .getAdminClient()
      .from('profiles')
      .update(dto)
      .eq('id', userId)
      .select(SAFE_PROFILE_COLUMNS)
      .single();

    if (error) {
      this.logger.error(`Error updating profile for user ${userId}: ${error.message}`);
      throw new InternalServerErrorException('Error al actualizar el perfil');
    }

    // Data already excludes totp_secret/backup_codes via explicit columns
    return data as unknown as SafeProfile;
  }

  async getProposals(userId: string): Promise<DbDesignProposal[]> {
    const { data, error } = await this.supabase
      .getAdminClient()
      .from('design_proposals')
      .select(PROPOSAL_COLUMNS)
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error) {
      this.logger.error(`Error fetching proposals for user ${userId}: ${error.message}`);
      throw new InternalServerErrorException('Error al recuperar las propuestas');
    }

    return data || [];
  }

  async updateDesignPreferences(
    userId: string,
    dto: UpdateDesignPreferencesDto,
  ): Promise<SafeProfile> {
    const preferences: DbDesignPreferences = {
      style: dto.style,
      colors: dto.colors,
      referenceImages: dto.referenceImages,
      comments: dto.comments,
    };

    const { data, error } = await this.supabase
      .getAdminClient()
      .from('profiles')
      .update({ design_preferences: preferences })
      .eq('id', userId)
      .select(SAFE_PROFILE_COLUMNS)
      .single();

    if (error) {
      this.logger.error(`Error updating design preferences for user ${userId}: ${error.message}`);
      throw new InternalServerErrorException('Error al actualizar las preferencias de diseño');
    }

    return data as unknown as SafeProfile;
  }

  async createProposal(userId: string, dto: CreateProposalDto): Promise<DbDesignProposal> {
    // Explicit field whitelist — defense in depth on top of global ValidationPipe
    // (whitelist:true, forbidNonWhitelisted:true). Prevents mass-assignment even if
    // the pipe is ever loosened, and makes the DB contract auditable at call site.
    const { data, error } = await this.supabase
      .getAdminClient()
      .from('design_proposals')
      .insert({
        title: dto.title,
        description: dto.description,
        proposed_details: dto.proposed_details,
        user_id: userId,
        status: 'requested',
      })
      .select(PROPOSAL_COLUMNS)
      .single();

    if (error) {
      this.logger.error(`Error creating proposal for user ${userId}: ${error.message}`);
      throw new InternalServerErrorException('Error al crear la propuesta');
    }

    return data;
  }
}
