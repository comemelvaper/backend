import {
  IsArray,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class CostProductMaterialDto {
  @IsString()
  id: string;

  @IsString()
  name: string;

  @IsNumber()
  @Min(0)
  cost: number;

  @IsNumber()
  @Min(0)
  qty: number;
}

export class CreateCostProductDto {
  @IsString()
  @MinLength(1)
  name: string;

  @IsNumber()
  @Min(0)
  unidadBase: number;

  @IsNumber()
  @Min(0)
  folios: number;

  @IsNumber()
  @Min(0)
  tintas: number;

  @IsNumber()
  @Min(0)
  maquinas: number;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CostProductMaterialDto)
  materials: CostProductMaterialDto[];

  @IsOptional()
  @IsNumber()
  @Min(0)
  pvp?: number;
}
