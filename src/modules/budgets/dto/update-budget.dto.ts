import {
  IsNumber,
  IsString,
  IsArray,
  ValidateNested,
  IsOptional,
  IsEnum,
  IsObject,
  IsBoolean,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';

export type BudgetStatus =
  | 'requested'
  | 'reviewing'
  | 'prepared'
  | 'accepted'
  | 'rejected'
  | 'in_progress'
  | 'completed';

export class UpdateBudgetItemDto {
  @ApiProperty()
  @IsString()
  @IsOptional()
  id?: string;

  @ApiProperty()
  @IsString()
  @IsOptional()
  productId?: string;

  @ApiProperty()
  @IsString()
  @IsOptional()
  productName?: string;

  @ApiProperty({ description: 'Nombre heredado para compatibilidad' })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiProperty()
  @IsNumber()
  quantity: number;

  @ApiProperty({ description: 'Precio unitario final (con extras)' })
  @IsNumber()
  @IsOptional()
  unitPrice?: number;

  @ApiProperty()
  @IsNumber()
  @IsOptional()
  pvp?: number;

  @ApiProperty()
  @IsNumber()
  @IsOptional()
  pvpUnidadBase?: number;

  @ApiProperty()
  @IsNumber()
  @IsOptional()
  pvpFolios?: number;

  @ApiProperty()
  @IsNumber()
  @IsOptional()
  pvpTintas?: number;

  @ApiProperty()
  @IsNumber()
  @IsOptional()
  pvpMaquinas?: number;

  @ApiProperty()
  @IsObject()
  @IsOptional()
  pvpMaterials?: Record<string, number>;
}

export class UpdateBudgetDto {
  @ApiProperty()
  @IsNumber()
  @IsOptional()
  finalPrice?: number;

  @ApiProperty()
  @IsString()
  @IsOptional()
  adminNotes?: string;

  @ApiProperty()
  @IsString()
  @IsOptional()
  admin_notes?: string;

  @ApiProperty()
  @IsNumber()
  @IsOptional()
  quantity?: number;

  @ApiProperty()
  @IsNumber()
  @IsOptional()
  discounts?: number;

  @ApiProperty({
    enum: [
      'requested',
      'reviewing',
      'prepared',
      'accepted',
      'rejected',
      'in_progress',
      'completed',
    ],
  })
  @IsEnum([
    'requested',
    'reviewing',
    'prepared',
    'accepted',
    'rejected',
    'in_progress',
    'completed',
  ])
  @IsOptional()
  status?: BudgetStatus;

  @ApiProperty({ type: [UpdateBudgetItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => UpdateBudgetItemDto)
  @IsOptional()
  items?: UpdateBudgetItemDto[];

  @ApiProperty()
  @IsObject()
  @IsOptional()
  proposed_details?: Record<string, any>;

  @ApiProperty()
  @IsString()
  @IsOptional()
  guest_name?: string;

  @ApiProperty()
  @IsString()
  @IsOptional()
  guest_email?: string;

  @ApiProperty()
  @IsString()
  @IsOptional()
  phone?: string;

  @ApiProperty()
  @IsString({ each: true })
  @IsArray()
  @IsOptional()
  images_urls?: string[];

  @ApiProperty({ description: 'Si es true, envía el email de notificación al cliente' })
  @IsBoolean()
  @IsOptional()
  sendToClient?: boolean;
}
