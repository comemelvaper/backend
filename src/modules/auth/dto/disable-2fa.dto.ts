import { IsString, Length } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class Disable2FADto {
  @ApiProperty({
    example: '123456',
    description: 'Código TOTP de 6 dígitos para confirmar',
  })
  @IsString()
  @Length(6, 6, { message: 'El código debe tener 6 dígitos' })
  token: string;
}
