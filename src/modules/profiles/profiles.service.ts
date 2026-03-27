import {
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { SupabaseService } from '../../common/supabase/supabase.service';
import {
  DbProfile,
  DbDesignProposal,
} from '../../common/interfaces/database.interfaces';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { CreateProposalDto } from './dto/create-proposal.dto';

export type SafeProfile = Omit<DbProfile, 'totp_secret' | 'backup_codes'>;

function sanitizeProfile(profile: DbProfile): SafeProfile {
  const { totp_secret: _totp, backup_codes: _bkp, ...safe } = profile;
  return safe;
}

@Injectable()
export class ProfilesService {
  private readonly logger = new Logger(ProfilesService.name);

  constructor(private readonly supabase: SupabaseService) {}

  async getProfile(userId: string): Promise<SafeProfile> {
    const { data, error } = await this.supabase
      .getClient()
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .single();

    if (error) {
      this.logger.error(
        `Error fetching profile for user ${userId}: ${error.message}`,
      );
      throw new NotFoundException('Perfil no encontrado');
    }

    return sanitizeProfile(data);
  }

  async updateProfile(
    userId: string,
    dto: UpdateProfileDto,
  ): Promise<SafeProfile> {
    const { data, error } = await this.supabase
      .getClient()
      .from('profiles')
      .update(dto)
      .eq('id', userId)
      .select()
      .single();

    if (error) {
      this.logger.error(
        `Error updating profile for user ${userId}: ${error.message}`,
      );
      throw new InternalServerErrorException('Error al actualizar el perfil');
    }

    return sanitizeProfile(data);
  }

  async getProposals(userId: string): Promise<DbDesignProposal[]> {
    const { data, error } = await this.supabase
      .getClient()
      .from('design_proposals')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error) {
      this.logger.error(
        `Error fetching proposals for user ${userId}: ${error.message}`,
      );
      throw new InternalServerErrorException(
        'Error al recuperar las propuestas',
      );
    }

    return data || [];
  }

  async createProposal(
    userId: string,
    dto: CreateProposalDto,
  ): Promise<DbDesignProposal> {
    const { data, error } = await this.supabase
      .getClient()
      .from('design_proposals')
      .insert({
        ...dto,
        user_id: userId,
        status: 'requested',
      })
      .select()
      .single();

    if (error) {
      this.logger.error(
        `Error creating proposal for user ${userId}: ${error.message}`,
      );
      throw new InternalServerErrorException('Error al crear la propuesta');
    }

    return data;
  }
}
