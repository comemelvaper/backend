import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsEmail,
  IsArray,
  IsIn,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export type GuestDesignPreferenceChoice = 'new_design' | 'admin_choice';

export class RequestGuestBudgetDto {
  @ApiProperty({ description: 'Nombre completo del invitado' })
  @IsString()
  @IsNotEmpty({ message: 'El nombre es obligatorio' })
  guestName: string;

  @ApiProperty({ description: 'Email de contacto del invitado' })
  @IsEmail({}, { message: 'El email debe ser válido' })
  guestEmail: string;

  @ApiPropertyOptional({ description: 'Teléfono de contacto (opcional)' })
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiProperty({ description: 'Título del presupuesto' })
  @IsString()
  @IsNotEmpty({ message: 'El título es obligatorio' })
  title: string;

  @ApiProperty({ description: 'Descripción detallada del presupuesto' })
  @IsString()
  @IsNotEmpty({ message: 'La descripción es obligatoria' })
  description: string;

  @ApiProperty({
    description: 'Preferencia de diseño',
    enum: ['new_design', 'admin_choice'],
  })
  @IsIn(['new_design', 'admin_choice'])
  designPreference: GuestDesignPreferenceChoice;

  @ApiPropertyOptional({
    description: 'URLs de imágenes de referencia subidas previamente',
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  imagesUrls?: string[];
}
