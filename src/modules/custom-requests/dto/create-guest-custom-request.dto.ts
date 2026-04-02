import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsArray,
  IsEmail,
  MaxLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateGuestCustomRequestDto {
  @ApiProperty({ description: 'Descripción de la solicitud personalizada' })
  @IsString({ message: 'La descripción debe ser texto' })
  @IsNotEmpty({ message: 'La descripción es obligatoria' })
  @MaxLength(2000)
  description: string;

  @ApiPropertyOptional({
    description: 'URLs de imágenes adjuntas',
    type: [String],
  })
  @IsOptional()
  @IsArray({ message: 'Las imágenes deben ser un array' })
  @IsString({ each: true, message: 'Cada URL debe ser texto' })
  images_urls?: string[];

  @ApiProperty({ description: 'Email del invitado' })
  @IsEmail({}, { message: 'El email no es válido' })
  guest_email: string;

  @ApiProperty({ description: 'Nombre del invitado' })
  @IsString({ message: 'El nombre debe ser texto' })
  @IsNotEmpty({ message: 'El nombre es obligatorio' })
  @MaxLength(200)
  guest_name: string;

  @ApiProperty({ description: 'Teléfono del invitado' })
  @IsString({ message: 'El teléfono debe ser texto' })
  @IsNotEmpty({ message: 'El teléfono es obligatorio' })
  @MaxLength(100)
  guest_phone: string;
}
