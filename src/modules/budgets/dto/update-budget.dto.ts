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
  name: string;

  @ApiProperty()
  @IsNumber()
  quantity: number;

  @ApiProperty()
  @IsNumber()
  unitPrice: number;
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
