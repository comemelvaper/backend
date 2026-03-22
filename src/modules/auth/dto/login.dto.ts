import { IsEmail, IsString, Length } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class LoginDto {
  @ApiProperty({
    example: 'user@example.com',
    description: 'Email del usuario',
  })
  @IsEmail({}, { message: 'Email inválido' })
  email: string;

  @ApiProperty({
    example: 'secret123',
    description: 'Contraseña',
    minLength: 4,
    maxLength: 10,
  })
  @IsString()
  @Length(4, 10, {
    message: 'La contraseña debe tener entre 4 y 10 caracteres',
  })
  password: string;
}
