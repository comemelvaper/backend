import { IsString, IsNotEmpty, MinLength, IsOptional } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateCategoryDto {
  @ApiProperty({ description: 'Nombre de la categoría', example: 'Llaveros' })
  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  name: string;

  @ApiPropertyOptional({
    description: 'URL de la imagen de fondo',
    example: 'https://...',
  })
  @IsString()
  @IsOptional()
  background_image_url?: string;

  @ApiPropertyOptional({
    description: 'Descripción de la categoría',
    example: 'Colección de llaveros artesanales',
  })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiPropertyOptional({
    description: 'URL de la imagen principal de la categoría',
    example: 'https://...',
  })
  @IsString()
  @IsOptional()
  image_url?: string;
}
