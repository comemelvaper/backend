import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsEmail,
  IsArray,
  IsIn,
  MinLength,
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

  @ApiProperty({ description: 'Teléfono de contacto' })
  @IsNotEmpty({ message: 'El teléfono es obligatorio' })
  @IsString()
  @MinLength(7, { message: 'El teléfono debe tener al menos 7 caracteres' })
  phone: string;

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

  @ApiPropertyOptional({
    description: 'Fecha deseada para el evento o entrega (YYYY-MM-DD)',
  })
  @IsOptional()
  @IsString()
  eventDate?: string;
}
