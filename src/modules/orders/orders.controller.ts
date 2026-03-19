import { Controller, Post, Get, Body, Req, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { OrdersService } from './orders.service';
import type { CreateOrderDto } from './dto/create-order.dto';
import { SupabaseAuthGuard } from '../auth/guards/auth.guard';
import type { DbOrder } from '../../common/interfaces/database.interfaces';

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
  @Get('my-orders')
  @UseGuards(SupabaseAuthGuard)
  @ApiOperation({ summary: 'Obtener pedidos del usuario autenticado' })
  @ApiResponse({ status: 200, description: 'Lista de pedidos del usuario' })
  async getMyOrders(@Req() req: AuthenticatedRequest): Promise<DbOrder[]> {
    const userId = req.user.id;
    return this.ordersService.findByUserId(userId);
  }

  @Post()
  @UseGuards(SupabaseAuthGuard)
  @ApiOperation({ summary: 'Crear un nuevo pedido' })
  @ApiResponse({ status: 201, description: 'Pedido creado' })
  async create(
    @Body() createOrderDto: CreateOrderDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<DbOrder> {
    return this.ordersService.saveOrder(createOrderDto, req.user.id);
  }

  @Post('payment-intent')
  @UseGuards(SupabaseAuthGuard)
  @ApiOperation({ summary: 'Crear PaymentIntent para una orden existente' })
  @ApiResponse({ status: 200, description: 'Client secret generado' })
  async createIntent(
    @Body('orderId') orderId: string,
    @Req() req: AuthenticatedRequest,
  ): Promise<PaymentIntentResponse> {
    const clientSecret = await this.ordersService.createPaymentIntentForOrder(orderId, req.user.id);
    return { clientSecret };
  }
}
