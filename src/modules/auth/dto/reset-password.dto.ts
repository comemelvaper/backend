import { IsString, Length } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class ResetPasswordDto {
  @ApiProperty({ description: 'Token de restablecimiento recibido por email' })
  @IsString()
  token: string;

  @ApiProperty({
    description: 'Nueva contraseña',
    minLength: 8,
    maxLength: 128,
  })
  @IsString()
  @Length(8, 128, {
    message: 'La contraseña debe tener entre 8 y 128 caracteres',
  })
  newPassword: string;
}
