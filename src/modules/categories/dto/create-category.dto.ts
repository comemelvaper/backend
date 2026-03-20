import { IsString, IsNotEmpty, MinLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CreateCategoryDto {
  @ApiProperty({ description: 'Nombre de la categoría', example: 'Llaveros' })
  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  name: string;
}
