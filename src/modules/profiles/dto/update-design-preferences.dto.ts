import { IsString, IsOptional, IsArray } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class UpdateDesignPreferencesDto {
  @ApiPropertyOptional({ description: 'Estilo de diseño preferido' })
  @IsOptional()
  @IsString({ message: 'El estilo debe ser texto' })
  style?: string;

  @ApiPropertyOptional({
    description: 'Colores preferidos',
    type: [String],
  })
  @IsOptional()
  @IsArray({ message: 'Los colores deben ser un array' })
  @IsString({ each: true, message: 'Cada color debe ser texto' })
  colors?: string[];

  @ApiPropertyOptional({
    description: 'URLs de imágenes de referencia',
    type: [String],
  })
  @IsOptional()
  @IsArray({ message: 'Las imágenes de referencia deben ser un array' })
  @IsString({ each: true, message: 'Cada URL debe ser texto' })
  referenceImages?: string[];

  @ApiPropertyOptional({
    description: 'Comentarios adicionales sobre preferencias',
  })
  @IsOptional()
  @IsString({ message: 'Los comentarios deben ser texto' })
  comments?: string;
}
