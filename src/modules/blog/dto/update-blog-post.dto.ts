import { IsString, IsOptional, IsBoolean, IsArray } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class UpdateBlogPostDto {
  @ApiPropertyOptional({ description: 'Título del artículo' })
  @IsOptional()
  @IsString({ message: 'El título debe ser texto' })
  title?: string;

  @ApiPropertyOptional({ description: 'Slug URL-friendly' })
  @IsOptional()
  @IsString({ message: 'El slug debe ser texto' })
  slug?: string;

  @ApiPropertyOptional({ description: 'Extracto corto del artículo' })
  @IsOptional()
  @IsString({ message: 'El extracto debe ser texto' })
  excerpt?: string;

  @ApiPropertyOptional({ description: 'Contenido completo del artículo' })
  @IsOptional()
  @IsString({ message: 'El contenido debe ser texto' })
  content?: string;

  @ApiPropertyOptional({ description: 'URL de la imagen de portada' })
  @IsOptional()
  @IsString({ message: 'La URL de la imagen debe ser texto' })
  cover_image_url?: string;

  @ApiPropertyOptional({ description: 'Estado de publicación' })
  @IsOptional()
  @IsBoolean({ message: 'El campo published debe ser booleano' })
  published?: boolean;

  @ApiPropertyOptional({ description: 'Tags del artículo', type: [String] })
  @IsOptional()
  @IsArray({ message: 'Los tags deben ser un array' })
  @IsString({ each: true, message: 'Cada tag debe ser texto' })
  tags?: string[];
}
