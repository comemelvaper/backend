import { IsString, Length } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class Verify2FADto {
  @ApiProperty({
    example: '123456',
    description: 'Código TOTP de 6 dígitos o código de respaldo',
  })
  @IsString()
  @Length(6, 8, { message: 'El código debe tener entre 6 y 8 caracteres' })
  token: string;

  @ApiProperty({ description: 'Token temporal de autenticación parcial' })
  @IsString()
  tempToken: string;
}
