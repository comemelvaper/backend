import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsArray,
  IsIn,
  IsDateString,
  MinLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export type DesignPreferenceChoice =
  | 'use_profile_prefs'
  | 'new_design'
  | 'admin_choice';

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

  @ApiProperty({ description: 'Teléfono de contacto' })
  @IsNotEmpty({ message: 'El teléfono es obligatorio' })
  @IsString()
  @MinLength(7, { message: 'El teléfono debe tener al menos 7 caracteres' })
  phone: string;

  @ApiPropertyOptional({
    description: 'URLs de imágenes de referencia subidas previamente',
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  imagesUrls?: string[];

  @ApiPropertyOptional({
    description: 'Preferencia de diseño',
    enum: ['use_profile_prefs', 'new_design', 'admin_choice'],
  })
  @IsOptional()
  @IsIn(['use_profile_prefs', 'new_design', 'admin_choice'])
  designPreference?: DesignPreferenceChoice;

  @ApiPropertyOptional({
    description: 'Fecha deseada para el evento o entrega (YYYY-MM-DD)',
  })
  @IsOptional()
  @IsDateString(
    {},
    { message: 'eventDate debe ser una fecha ISO válida (YYYY-MM-DD)' },
  )
  eventDate?: string;
}
