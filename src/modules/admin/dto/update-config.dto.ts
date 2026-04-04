import { IsString, IsNotEmpty, MaxLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class UpdateConfigDto {
  @ApiProperty({
    description: 'Nuevo valor para la configuración',
    example: 'https://images.pexels.com/...',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000, {
    message: 'El valor de configuración no puede superar los 2000 caracteres',
  })
  value: string;
}
