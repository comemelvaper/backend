import {
  IsNumber,
  IsString,
  IsArray,
  ValidateNested,
  IsOptional,
} from 'class-validator';
import { Type } from 'class-transformer';

export class BudgetItemDto {
  @IsString()
  name: string;

  @IsNumber()
  quantity: number;

  @IsNumber()
  unitPrice: number;
}

export class FinalizeBudgetDto {
  @IsString()
  description: string;

  @IsNumber()
  finalPrice: number;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BudgetItemDto)
  @IsOptional()
  items?: BudgetItemDto[];

  @IsNumber()
  @IsOptional()
  discount?: number;

  @IsNumber()
  @IsOptional()
  productQty?: number;
}
