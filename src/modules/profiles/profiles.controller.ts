import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  UseGuards,
  Req,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { ProfilesService } from './profiles.service';
import {
  SupabaseAuthGuard,
  SoftAuthGuard,
} from '../auth/guards/auth.guard';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { CreateProposalDto } from './dto/create-proposal.dto';
import { UpdateDesignPreferencesDto } from './dto/update-design-preferences.dto';
import { DbDesignProposal } from '../../common/interfaces/database.interfaces';
import { SafeProfile } from './profiles.service';

interface AuthenticatedRequest extends Request {
  user: {
    id: string;
    email: string;
  };
}

@ApiTags('Profiles')
@Controller('profiles')
@UseGuards(SupabaseAuthGuard)
export class ProfilesController {
  constructor(private readonly profilesService: ProfilesService) {}

  @Get('me')
  @ApiOperation({ summary: 'Obtener el perfil del usuario autenticado' })
  @ApiResponse({ status: 200, description: 'Perfil recuperado exitosamente' })
  async getMyProfile(@Req() req: AuthenticatedRequest): Promise<SafeProfile> {
    return this.profilesService.getProfile(req.user.id);
  }

  @Patch('me')
  @ApiOperation({ summary: 'Actualizar el perfil del usuario autenticado' })
  @ApiResponse({ status: 200, description: 'Perfil actualizado exitosamente' })
  async updateMyProfile(
    @Req() req: AuthenticatedRequest,
    @Body() dto: UpdateProfileDto,
  ): Promise<SafeProfile & { message: string }> {
    const profile = await this.profilesService.updateProfile(req.user.id, dto);
    return { ...profile, message: 'Perfil actualizado' };
  }

  @Patch('design-preferences')
  @ApiOperation({ summary: 'Actualizar preferencias de diseño del usuario' })
  @ApiResponse({
    status: 200,
    description: 'Preferencias de diseño actualizadas',
  })
  async updateDesignPreferences(
    @Req() req: AuthenticatedRequest,
    @Body() dto: UpdateDesignPreferencesDto,
  ): Promise<SafeProfile & { message: string }> {
    const profile = await this.profilesService.updateDesignPreferences(
      req.user.id,
      dto,
    );
    return { ...profile, message: 'Preferencias de diseño actualizadas' };
  }

  @Get('me/proposals')
  @UseGuards(SoftAuthGuard)
  @ApiOperation({ summary: 'Obtener propuestas de diseño del usuario' })
  @ApiResponse({ status: 200, description: 'Propuestas recuperadas' })
  async getMyProposals(
    @Req() req: AuthenticatedRequest,
  ): Promise<DbDesignProposal[]> {
    if (!req.user) return [];
    return this.profilesService.getProposals(req.user.id);
  }

  @Post('me/proposals')
  @ApiOperation({ summary: 'Crear una nueva propuesta de diseño' })
  @ApiResponse({ status: 201, description: 'Propuesta creada' })
  async createMyProposal(
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreateProposalDto,
  ): Promise<DbDesignProposal & { message: string }> {
    const proposal = await this.profilesService.createProposal(
      req.user.id,
      dto,
    );
    return { ...proposal, message: 'Propuesta de diseño enviada' };
  }
}
