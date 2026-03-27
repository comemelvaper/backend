import {
  IsString,
  IsNumber,
  IsBoolean,
  IsArray,
  IsIn,
  IsOptional,
  Min,
  Max,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateSpecialEventDto {
  @ApiProperty({
    description: 'Tipo de evento',
    enum: ['boda', 'bautizo', 'comunion'],
    example: 'boda',
  })
  @IsIn(['boda', 'bautizo', 'comunion'])
  event_type!: 'boda' | 'bautizo' | 'comunion';

  @ApiProperty({
    description: 'Título del paquete',
    example: 'Paquete Boda Premium',
  })
  @IsString()
  title!: string;

  @ApiPropertyOptional({ description: 'Descripción del paquete' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({
    description: 'Cantidad mínima para el descuento',
    example: 10,
  })
  @IsNumber()
  @Min(1)
  min_quantity!: number;

  @ApiProperty({ description: 'Porcentaje de descuento (0-100)', example: 15 })
  @IsNumber()
  @Min(0)
  @Max(100)
  discount_percentage!: number;

  @ApiProperty({ description: 'URLs de fotos del paquete', type: [String] })
  @IsArray()
  @IsString({ each: true })
  photo_urls!: string[];

  @ApiPropertyOptional({
    description: 'Si el paquete está activo',
    default: true,
  })
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}
