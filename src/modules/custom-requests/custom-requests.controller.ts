import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Body,
  Query,
  UseGuards,
  Req,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CustomRequestsService } from './custom-requests.service';
import { SupabaseAuthGuard, AdminGuard } from '../auth/guards/auth.guard';
import type {
  PaginationDto,
  PaginatedResponse,
} from '../../common/dto/pagination.dto';
import type { DbCustomRequest } from '../../common/interfaces/database.interfaces';

interface AuthenticatedRequest {
  user: { id: string; profile: { role: string } };
}

@ApiTags('Custom Requests')
@Controller('custom-requests')
export class CustomRequestsController {
  constructor(private readonly customRequestsService: CustomRequestsService) {}

  @Get()
  @UseGuards(SupabaseAuthGuard)
  @ApiOperation({
    summary: 'Listar solicitudes (usuario: propias, admin: todas)',
  })
  @ApiResponse({ status: 200, description: 'Lista de solicitudes' })
  async findAll(
    @Query() pagination: PaginationDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<PaginatedResponse<DbCustomRequest>> {
    return this.customRequestsService.findAll(
      req.user.id,
      req.user.profile.role,
      pagination,
    );
  }

  @Post()
  @UseGuards(SupabaseAuthGuard)
  @ApiOperation({ summary: 'Crear solicitud personalizada (autenticado)' })
  @ApiResponse({ status: 201, description: 'Solicitud creada' })
  async create(
    @Body()
    body: {
      description: string;
      images_urls?: string[];
    },
    @Req() req: AuthenticatedRequest,
  ): Promise<DbCustomRequest> {
    return this.customRequestsService.create(body, req.user.id);
  }

  @Post('guest')
  @Throttle({ default: { ttl: 900000, limit: 5 } })
  @ApiOperation({ summary: 'Crear solicitud personalizada (invitado)' })
  @ApiResponse({ status: 201, description: 'Solicitud creada' })
  async createGuest(
    @Body()
    body: {
      description: string;
      images_urls?: string[];
      guest_email: string;
      guest_name: string;
      guest_phone: string;
    },
  ): Promise<DbCustomRequest> {
    return this.customRequestsService.create(body, null);
  }

  @Patch(':id/respond')
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @ApiOperation({ summary: 'Responder solicitud (admin)' })
  @ApiResponse({ status: 200, description: 'Solicitud respondida' })
  async respond(
    @Param('id') id: string,
    @Body() body: { admin_response: string; proposed_price: number },
  ): Promise<DbCustomRequest> {
    return this.customRequestsService.respond(id, body);
  }
}
