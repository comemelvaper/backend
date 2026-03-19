import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { AdminService } from './admin.service';
import { SupabaseAuthGuard, AdminGuard } from '../auth/guards/auth.guard';
import type { DbProfile } from '../../common/interfaces/database.interfaces';

interface CustomerHistoryResponse {
  customer: Record<string, unknown>;
  orders: Record<string, unknown>[];
  budgets: Record<string, unknown>[];
  stats: {
    totalSpent: number;
    pendingBudgets: number;
  };
}

/**
 * @controller AdminController
 * @description Panel de administración: gestión de clientes y vista 360°.
 */
@ApiTags('Admin')
@Controller('admin')
@UseGuards(SupabaseAuthGuard, AdminGuard)
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  /**
   * Lista todos los perfiles de clientes.
   */
  @Get('customers')
  @ApiOperation({ summary: 'Obtener todos los clientes' })
  @ApiResponse({ status: 200, description: 'Lista de clientes' })
  @ApiResponse({ status: 403, description: 'Acceso denegado' })
  async getAllCustomers(): Promise<DbProfile[]> {
    return this.adminService.getAllCustomers();
  }

  /**
   * Vista 360° de un cliente: perfil, pedidos, presupuestos y estadísticas.
   */
  @Get('customers/:id')
  @ApiOperation({ summary: 'Obtener historial completo de un cliente' })
  @ApiResponse({ status: 200, description: 'Vista 360° del cliente' })
  @ApiResponse({ status: 404, description: 'Cliente no encontrado' })
  @ApiResponse({ status: 403, description: 'Acceso denegado' })
  async getCustomerHistory(
    @Param('id') id: string,
  ): Promise<CustomerHistoryResponse> {
    return this.adminService.getCustomerHistory(id);
  }
}
