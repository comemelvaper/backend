import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsBoolean,
  IsNumber,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreatePortfolioItemDto {
  @ApiProperty({ description: 'Título del item' })
  @IsString({ message: 'El título debe ser texto' })
  @IsNotEmpty({ message: 'El título es obligatorio' })
  title: string;

  @ApiPropertyOptional({ description: 'Descripción del item' })
  @IsOptional()
  @IsString({ message: 'La descripción debe ser texto' })
  description?: string;

  @ApiProperty({ description: 'URL de la imagen' })
  @IsString({ message: 'La URL de la imagen debe ser texto' })
  @IsNotEmpty({ message: 'La imagen es obligatoria' })
  image_url: string;

  @ApiPropertyOptional({ description: 'Categoría del item' })
  @IsOptional()
  @IsString({ message: 'La categoría debe ser texto' })
  category?: string;

  @ApiPropertyOptional({ description: 'Orden de visualización', default: 0 })
  @IsOptional()
  @IsNumber({}, { message: 'El orden debe ser un número' })
  display_order?: number;

  @ApiPropertyOptional({
    description: 'Publicar inmediatamente',
    default: false,
  })
  @IsOptional()
  @IsBoolean({ message: 'El campo published debe ser booleano' })
  published?: boolean;
}
