import { IsString, IsNotEmpty, IsOptional } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class RequestBudgetDto {
  @ApiProperty({ description: 'Título del presupuesto' })
  @IsString()
  @IsNotEmpty({ message: 'El título es obligatorio' })
  title: string;

  @ApiProperty({ description: 'Descripción detallada del presupuesto' })
  @IsString()
  @IsNotEmpty({ message: 'La descripción es obligatoria' })
  description: string;

  @ApiPropertyOptional({
    description: 'ID del producto relacionado (opcional)',
  })
  @IsOptional()
  @IsString()
  productId?: string;
}
