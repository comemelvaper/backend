import {
  IsNumber,
  IsOptional,
  IsString,
  IsArray,
  Min,
  Max,
  MaxLength,
  ArrayMaxSize,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateReviewDto {
  @ApiProperty({ description: 'Puntuación (1-5)', minimum: 1, maximum: 5 })
  @IsNumber({}, { message: 'La puntuación debe ser un número' })
  @Min(1, { message: 'La puntuación mínima es 1' })
  @Max(5, { message: 'La puntuación máxima es 5' })
  rating: number;

  @ApiPropertyOptional({
    description: 'Comentario de la reseña (máx. 1000 caracteres)',
  })
  @IsOptional()
  @IsString({ message: 'El comentario debe ser texto' })
  @MaxLength(1000, {
    message: 'El comentario no puede superar los 1000 caracteres',
  })
  comment?: string;

  @ApiPropertyOptional({
    description: 'URLs de fotos adjuntas (máx. 3)',
    type: [String],
  })
  @IsOptional()
  @IsArray({ message: 'Las fotos deben ser un array' })
  @IsString({ each: true, message: 'Cada foto debe ser una URL válida' })
  @ArrayMaxSize(3, { message: 'Se permiten máximo 3 fotos' })
  photos?: string[];
}
