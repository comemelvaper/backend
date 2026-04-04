import {
  Controller,
  Post,
  Get,
  Patch,
  Body,
  Req,
  Res,
  Query,
  Param,
  UseGuards,
  NotFoundException,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { OrdersService } from './orders.service';
import { NotificationsService } from '../notifications/notifications.service';
import { CreateOrderDto } from './dto/create-order.dto';
import { UpdateOrderStatusDto } from './dto/update-order-status.dto';
import { PaymentIntentDto } from './dto/payment-intent.dto';
import {
  SupabaseAuthGuard,
  AdminGuard,
  SoftAuthGuard,
} from '../auth/guards/auth.guard';
import {
  PaginationDto,
  PaginatedResponse,
} from '../../common/dto/pagination.dto';
import type { DbOrderItem } from '../../common/interfaces/database.interfaces';
import { SanitizedOrder } from '../../common/utils/sanitize-response';

interface AuthenticatedRequest {
  user: {
    id: string;
  };
}

interface PaymentIntentResponse {
  clientSecret: string;
}

/**
 * @controller OrdersController
 * @description Gestión de pedidos: creación, listado y pagos con Stripe.
 */
@ApiTags('Orders')
@Controller('orders')
export class OrdersController {
  constructor(
    private readonly ordersService: OrdersService,
    private readonly notificationsService: NotificationsService,
  ) {}

  /**
   * Obtiene los pedidos del usuario logueado.
   * Seguridad: Identidad extraída de la Cookie segura.
   */
  @Get('admin/all')
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @ApiOperation({ summary: 'Listar todas las órdenes (admin, paginado)' })
  @ApiResponse({ status: 200, description: 'Lista de todas las órdenes' })
  async getAllOrders(
    @Query() pagination: PaginationDto,
    @Query('status') status?: string,
  ): Promise<PaginatedResponse<SanitizedOrder>> {
    return this.ordersService.findAllOrdersPaginated(pagination, status);
  }

  @Get('my-orders')
  @UseGuards(SoftAuthGuard)
  @ApiOperation({ summary: 'Obtener pedidos del usuario (paginado)' })
  @ApiResponse({ status: 200, description: 'Lista de pedidos del usuario' })
  async getMyOrders(
    @Query() pagination: PaginationDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<PaginatedResponse<SanitizedOrder>> {
    if (!req.user) {
      return {
        data: [],
        meta: { page: 1, limit: 20, total: 0, totalPages: 0 },
      };
    }
    return this.ordersService.findByUserIdPaginated(req.user.id, pagination);
  }

  @Get(':id')
  @UseGuards(SupabaseAuthGuard)
  @ApiOperation({ summary: 'Detalle de una orden' })
  @ApiResponse({ status: 200, description: 'Detalle de la orden con items' })
  async getOrder(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
  ): Promise<
    SanitizedOrder & {
      items: Omit<DbOrderItem, 'order_id'>[];
    }
  > {
    return this.ordersService.findOrderById(id, req.user.id);
  }

  @Post()
  @Throttle({ short: { ttl: 60000, limit: 5 } })
  @UseGuards(SupabaseAuthGuard)
  @ApiOperation({ summary: 'Crear un nuevo pedido' })
  @ApiResponse({ status: 201, description: 'Pedido creado' })
  async create(
    @Body() createOrderDto: CreateOrderDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<SanitizedOrder & { message: string }> {
    const order = await this.ordersService.saveOrder(
      createOrderDto,
      req.user.id,
    );
    return { ...order, message: 'Pedido creado correctamente' };
  }

  @Post('payment-intent')
  @Throttle({ short: { ttl: 60000, limit: 5 } })
  @UseGuards(SupabaseAuthGuard)
  @ApiOperation({ summary: 'Crear PaymentIntent para una orden existente' })
  @ApiResponse({ status: 200, description: 'Client secret generado' })
  async createIntent(
    @Body() dto: PaymentIntentDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<PaymentIntentResponse> {
    const clientSecret = await this.ordersService.createPaymentIntentForOrder(
      dto.orderId,
      req.user.id,
    );
    return { clientSecret };
  }

  @Post(':id/disputes')
  @Throttle({ short: { ttl: 60000, limit: 3 } })
  @UseGuards(SupabaseAuthGuard)
  @ApiOperation({ summary: 'Reportar un problema con un pedido' })
  @ApiResponse({ status: 201, description: 'Reclamación recibida' })
  async reportDispute(
    @Param('id') orderId: string,
    @Body() body: { reason: string; description: string },
    @Req() req: AuthenticatedRequest,
  ): Promise<{ message: string }> {
    const order = await this.ordersService.findOrderById(orderId, req.user.id);
    if (!order) throw new NotFoundException('Pedido no encontrado');

    await this.notificationsService.sendDisputeEmail({
      orderId,
      reference: order.id.slice(0, 8),
      userId: req.user.id,
      reason: body.reason,
      description: body.description,
    });

    return {
      message: 'Reclamación recibida. Te contactaremos en menos de 24 horas.',
    };
  }

  @Get('admin/export/csv')
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @ApiOperation({ summary: 'Exportar todos los pedidos como CSV (admin)' })
  @ApiResponse({ status: 200, description: 'Archivo CSV generado' })
  async exportOrdersCsv(@Res() res: Response): Promise<void> {
    const csvContent = await this.ordersService.exportOrdersCsv();
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="pedidos-marta.csv"',
    );
    res.send(csvContent);
  }

  @Patch(':id/status')
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @ApiOperation({ summary: 'Actualizar estado de orden (admin)' })
  @ApiResponse({ status: 200, description: 'Estado actualizado' })
  async updateStatus(
    @Param('id') id: string,
    @Body() dto: UpdateOrderStatusDto,
  ): Promise<SanitizedOrder & { message: string }> {
    const order = await this.ordersService.updateOrderStatus(
      id,
      dto.status,
      dto.tracking_number,
    );
    return {
      ...order,
      message: `Estado del pedido actualizado a "${dto.status}"`,
    };
  }
}
