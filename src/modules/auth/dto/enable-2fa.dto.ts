import { IsString, Matches } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class Enable2FADto {
  @ApiProperty({ example: '123456', description: 'Código TOTP de 6 dígitos' })
  @IsString()
  @Matches(/^\d{6}$/, { message: 'Token must be exactly 6 digits' })
  token: string;

  @ApiProperty({ description: 'Secret TOTP generado en el paso de setup' })
  @IsString()
  @Matches(/^[A-Z2-7]+=*$/i, { message: 'Secret must be valid base32' })
  secret: string;
}
