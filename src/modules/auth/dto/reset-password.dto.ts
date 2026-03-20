import { IsString, Length } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class ResetPasswordDto {
  @ApiProperty({ description: 'Token de restablecimiento recibido por email' })
  @IsString()
  token: string;

  @ApiProperty({ description: 'Nueva contraseña', minLength: 6, maxLength: 6 })
  @IsString()
  @Length(6, 6, { message: 'La contraseña debe tener exactamente 6 caracteres' })
  newPassword: string;
}
