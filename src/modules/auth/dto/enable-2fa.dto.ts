import { IsString, Length } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class Enable2FADto {
  @ApiProperty({ example: '123456', description: 'Código TOTP de 6 dígitos' })
  @IsString()
  @Length(6, 6, { message: 'El código debe tener 6 dígitos' })
  token: string;

  @ApiProperty({ description: 'Secret TOTP generado en el paso de setup' })
  @IsString()
  secret: string;
}
