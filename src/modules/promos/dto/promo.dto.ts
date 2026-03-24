import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsNotEmpty, IsOptional, IsBoolean } from 'class-validator';

export class CreatePromoDto {
  @ApiProperty({ description: 'Código del cupón asociado', required: false })
  @IsString()
  @IsOptional()
  coupon_code?: string;

  @ApiProperty({ description: 'Texto en español' })
  @IsString()
  @IsNotEmpty()
  text_es: string;

  @ApiProperty({ description: 'Texto en inglés' })
  @IsString()
  @IsNotEmpty()
  text_en: string;

  @ApiProperty({ description: 'Estado de la promo', default: true })
  @IsBoolean()
  @IsOptional()
  active?: boolean;
}

export class UpdatePromoDto {
  @IsString()
  @IsOptional()
  coupon_code?: string;

  @IsString()
  @IsOptional()
  text_es?: string;

  @IsString()
  @IsOptional()
  text_en?: string;

  @IsBoolean()
  @IsOptional()
  active?: boolean;
}
