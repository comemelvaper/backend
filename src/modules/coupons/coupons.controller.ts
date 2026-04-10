import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { NoCacheCacheControlInterceptor } from '../../common/interceptors/cache-control.interceptor';
import { CouponsService } from './coupons.service';
import { CreateCouponDto } from './dto/create-coupon.dto';
import { UpdateCouponDto } from './dto/update-coupon.dto';
import { SupabaseAuthGuard, AdminGuard } from '../auth/guards/auth.guard';
import type { DbCoupon } from '../../common/interfaces/database.interfaces';

@ApiTags('Coupons')
@Controller('coupons')
export class CouponsController {
  constructor(private readonly couponsService: CouponsService) {}

  /**
   * Obtiene los cupones activos (Público).
   */
  @Get('active')
  @ApiOperation({ summary: 'Get active coupons (Public)' })
  @ApiResponse({ status: 200, description: 'List of active coupons' })
  async findActive(): Promise<DbCoupon[]> {
    return this.couponsService.findActive();
  }

  @Get('category/:categoryId')
  @ApiOperation({ summary: 'Get active coupons for a category' })
  @ApiResponse({ status: 200, description: 'List of active coupons' })
  async findByCategory(
    @Param('categoryId') categoryId: string,
  ): Promise<DbCoupon[]> {
    return this.couponsService.findByCategory(categoryId);
  }

  @Get()
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @UseInterceptors(NoCacheCacheControlInterceptor)
  @ApiOperation({ summary: 'List all coupons (Admin)' })
  @ApiResponse({ status: 200, description: 'List of coupons' })
  async findAll(): Promise<DbCoupon[]> {
    return this.couponsService.findAll();
  }

  @Get('validate/:code')
  @Throttle({ short: { ttl: 60000, limit: 10 } })
  @ApiOperation({ summary: 'Validate a coupon code for use' })
  @ApiResponse({ status: 200, description: 'Coupon is valid' })
  @ApiResponse({ status: 400, description: 'Coupon is invalid' })
  @ApiResponse({ status: 404, description: 'Coupon not found' })
  async validateCoupon(
    @Param('code') code: string,
    @Query('orderAmount') orderAmount?: string,
  ): Promise<DbCoupon> {
    const amount = orderAmount ? parseFloat(orderAmount) : undefined;
    return this.couponsService.validateCoupon(code, amount);
  }

  @Get('code/:code')
  @ApiOperation({ summary: 'Get a coupon by code' })
  @ApiResponse({ status: 200, description: 'Coupon found' })
  @ApiResponse({ status: 404, description: 'Coupon not found' })
  async findByCode(@Param('code') code: string): Promise<DbCoupon> {
    return this.couponsService.findByCode(code);
  }

  @Get(':id')
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @ApiOperation({ summary: 'Get a coupon by ID (Admin)' })
  @ApiResponse({ status: 200, description: 'Coupon found' })
  @ApiResponse({ status: 404, description: 'Coupon not found' })
  async findOne(@Param('id') id: string): Promise<DbCoupon> {
    return this.couponsService.findOne(id);
  }

  @Post()
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @ApiOperation({ summary: 'Create a new coupon (Admin)' })
  @ApiResponse({ status: 201, description: 'Coupon created' })
  async create(
    @Body() createCouponDto: CreateCouponDto,
  ): Promise<DbCoupon & { message: string }> {
    const coupon = await this.couponsService.create(createCouponDto);
    return { ...coupon, message: 'Cupón creado correctamente' };
  }

  @Patch(':id')
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @ApiOperation({ summary: 'Update a coupon (Admin)' })
  @ApiResponse({ status: 200, description: 'Coupon updated' })
  async update(
    @Param('id') id: string,
    @Body() updateCouponDto: UpdateCouponDto,
  ): Promise<DbCoupon & { message: string }> {
    const coupon = await this.couponsService.update(id, updateCouponDto);
    return { ...coupon, message: 'Cupón actualizado' };
  }

  @Delete(':id')
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @ApiOperation({ summary: 'Delete a coupon (Admin)' })
  @ApiResponse({ status: 200, description: 'Coupon deleted' })
  async remove(@Param('id') id: string): Promise<{ message: string }> {
    await this.couponsService.remove(id);
    return { message: 'Cupón eliminado' };
  }
}
