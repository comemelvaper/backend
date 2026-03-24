import { IsString, IsNotEmpty, IsOptional } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class RequestBudgetDto {
  @ApiProperty({ description: 'Título del presupuesto' })
  @IsString()
  @IsNotEmpty({ message: 'El título es obligatorio' })
  title: string;

  @ApiProperty({ description: 'Descripción detallada del presupuesto' })
  @IsString()
  @IsNotEmpty({ message: 'La descripción es obligatoria' })
  description: string;

  @ApiPropertyOptional({
    description: 'ID del producto relacionado (opcional)',
  })
  @IsOptional()
  @IsString()
  productId?: string;

  @ApiPropertyOptional({
    description: 'URL del archivo de diseño adjunto (opcional)',
  })
  @IsOptional()
  @IsString()
  designFileUrl?: string;

  @ApiPropertyOptional({
    description:
      'Preferencias de diseño en formato JSON stringified (opcional)',
  })
  @IsOptional()
  @IsString()
  designPreferences?: string;
}
