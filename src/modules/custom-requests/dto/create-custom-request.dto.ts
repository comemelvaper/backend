import { IsString, IsNotEmpty, IsOptional, IsArray } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateCustomRequestDto {
  @ApiProperty({ description: 'Descripción de la solicitud personalizada' })
  @IsString({ message: 'La descripción debe ser texto' })
  @IsNotEmpty({ message: 'La descripción es obligatoria' })
  description: string;

  @ApiPropertyOptional({
    description: 'URLs de imágenes adjuntas',
    type: [String],
  })
  @IsOptional()
  @IsArray({ message: 'Las imágenes deben ser un array' })
  @IsString({ each: true, message: 'Cada URL debe ser texto' })
  images_urls?: string[];
}
