import { IsString, IsOptional, IsBoolean, IsNumber } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class UpdatePortfolioItemDto {
  @ApiPropertyOptional({ description: 'Título del item' })
  @IsOptional()
  @IsString({ message: 'El título debe ser texto' })
  title?: string;

  @ApiPropertyOptional({ description: 'Descripción del item' })
  @IsOptional()
  @IsString({ message: 'La descripción debe ser texto' })
  description?: string;

  @ApiPropertyOptional({ description: 'URL de la imagen' })
  @IsOptional()
  @IsString({ message: 'La URL de la imagen debe ser texto' })
  image_url?: string;

  @ApiPropertyOptional({ description: 'Categoría del item' })
  @IsOptional()
  @IsString({ message: 'La categoría debe ser texto' })
  category?: string;

  @ApiPropertyOptional({ description: 'Orden de visualización' })
  @IsOptional()
  @IsNumber({}, { message: 'El orden debe ser un número' })
  display_order?: number;

  @ApiPropertyOptional({ description: 'Estado de publicación' })
  @IsOptional()
  @IsBoolean({ message: 'El campo published debe ser booleano' })
  published?: boolean;
}
