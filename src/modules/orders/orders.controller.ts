import {
  Controller,
  Post,
  Get,
  Patch,
  Body,
  Req,
  Query,
  Param,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { OrdersService } from './orders.service';
import { CreateOrderDto } from './dto/create-order.dto';
import { UpdateOrderStatusDto } from './dto/update-order-status.dto';
import { PaymentIntentDto } from './dto/payment-intent.dto';
import { SupabaseAuthGuard, AdminGuard } from '../auth/guards/auth.guard';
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
  constructor(private readonly ordersService: OrdersService) {}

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
  @UseGuards(SupabaseAuthGuard)
  @ApiOperation({ summary: 'Obtener pedidos del usuario (paginado)' })
  @ApiResponse({ status: 200, description: 'Lista de pedidos del usuario' })
  async getMyOrders(
    @Query() pagination: PaginationDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<PaginatedResponse<SanitizedOrder>> {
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
