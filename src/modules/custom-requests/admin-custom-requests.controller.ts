import {
  Controller,
  Get,
  Patch,
  Param,
  Body,
  Query,
  UseGuards,
  UseInterceptors,
  Req,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { NoCacheCacheControlInterceptor } from '../../common/interceptors/cache-control.interceptor';
import { AuditInterceptor } from '../../common/interceptors/audit.interceptor';
import { CustomRequestsService } from './custom-requests.service';
import { RespondCustomRequestDto } from './dto/respond-custom-request.dto';
import { SupabaseAuthGuard, AdminGuard } from '../auth/guards/auth.guard';
import type {
  PaginationDto,
  PaginatedResponse,
} from '../../common/dto/pagination.dto';
import type { DbCustomRequest } from '../../common/interfaces/database.interfaces';

interface AuthenticatedRequest {
  user: { id: string; profile: { role: string } };
}

/**
 * Admin alias controller: forwards /admin/custom-requests/* to CustomRequestsService.
 * The frontend calls /admin/custom-requests; the main controller lives at /custom-requests.
 */
@ApiTags('Admin Custom Requests')
@Controller('admin/custom-requests')
@UseGuards(SupabaseAuthGuard, AdminGuard)
@UseInterceptors(NoCacheCacheControlInterceptor, AuditInterceptor)
export class AdminCustomRequestsController {
  constructor(private readonly customRequestsService: CustomRequestsService) {}

  @Get()
  @ApiOperation({ summary: 'Listar todas las solicitudes (admin)' })
  @ApiResponse({ status: 200, description: 'Lista de solicitudes' })
  async findAll(
    @Query() pagination: PaginationDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<PaginatedResponse<DbCustomRequest>> {
    return this.customRequestsService.findAll(req.user.id, 'admin', pagination);
  }

  @Patch(':id/respond')
  @ApiOperation({ summary: 'Responder solicitud (admin)' })
  @ApiResponse({ status: 200, description: 'Solicitud respondida' })
  async respond(
    @Param('id') id: string,
    @Body() dto: RespondCustomRequestDto,
  ): Promise<DbCustomRequest & { message: string }> {
    const request = await this.customRequestsService.respond(id, dto);
    return { ...request, message: 'Respuesta enviada al cliente' };
  }
}
