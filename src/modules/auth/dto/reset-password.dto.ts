import { IsString, Length } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class ResetPasswordDto {
  @ApiProperty({ description: 'Token de restablecimiento recibido por email' })
  @IsString()
  token: string;

  @ApiProperty({ description: 'Nueva contraseña', minLength: 4, maxLength: 10 })
  @IsString()
  @Length(4, 10, {
    message: 'La contraseña debe tener entre 4 y 10 caracteres',
  })
  newPassword: string;
}
