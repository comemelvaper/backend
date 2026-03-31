import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsBoolean,
  IsArray,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateBlogPostDto {
  @ApiProperty({ description: 'Título del artículo' })
  @IsString({ message: 'El título debe ser texto' })
  @IsNotEmpty({ message: 'El título es obligatorio' })
  title: string;

  @ApiPropertyOptional({
    description:
      'Slug URL-friendly (se genera automáticamente si no se provee)',
  })
  @IsOptional()
  @IsString({ message: 'El slug debe ser texto' })
  slug?: string;

  @ApiPropertyOptional({ description: 'Extracto corto del artículo' })
  @IsOptional()
  @IsString({ message: 'El extracto debe ser texto' })
  excerpt?: string;

  @ApiProperty({ description: 'Contenido completo del artículo' })
  @IsString({ message: 'El contenido debe ser texto' })
  @IsNotEmpty({ message: 'El contenido es obligatorio' })
  content: string;

  @ApiPropertyOptional({ description: 'URL de la imagen de portada' })
  @IsOptional()
  @IsString({ message: 'La URL de la imagen debe ser texto' })
  cover_image_url?: string;

  @ApiPropertyOptional({
    description: 'Publicar inmediatamente',
    default: false,
  })
  @IsOptional()
  @IsBoolean({ message: 'El campo published debe ser booleano' })
  published?: boolean;

  @ApiPropertyOptional({ description: 'Tags del artículo', type: [String] })
  @IsOptional()
  @IsArray({ message: 'Los tags deben ser un array' })
  @IsString({ each: true, message: 'Cada tag debe ser texto' })
  tags?: string[];
}
