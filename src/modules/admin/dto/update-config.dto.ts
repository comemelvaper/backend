import { IsString, IsNotEmpty } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class UpdateConfigDto {
  @ApiProperty({
    description: 'Nuevo valor para la configuración',
    example: 'https://images.pexels.com/...',
  })
  @IsString()
  @IsNotEmpty()
  value: string;
}
