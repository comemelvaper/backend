import {
  IsNumber,
  IsString,
  IsArray,
  ValidateNested,
  IsOptional,
  IsEnum,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';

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
  @IsNumber()
  @IsOptional()
  quantity?: number;

  @ApiProperty()
  @IsNumber()
  @IsOptional()
  discounts?: number;

  @ApiProperty({ enum: ['requested', 'reviewing', 'completed', 'accepted', 'rejected'] })
  @IsEnum(['requested', 'reviewing', 'completed', 'accepted', 'rejected'])
  @IsOptional()
  status?: string;

  @ApiProperty({ type: [UpdateBudgetItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => UpdateBudgetItemDto)
  @IsOptional()
  items?: UpdateBudgetItemDto[];
}
