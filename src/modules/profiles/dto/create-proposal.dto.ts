import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsNotEmpty, IsOptional, IsObject } from 'class-validator';

export class CreateProposalDto {
  @ApiProperty({ description: 'Título de la propuesta' })
  @IsString()
  @IsNotEmpty()
  title: string;

  @ApiProperty({ description: 'Descripción detallada de la propuesta' })
  @IsString()
  @IsNotEmpty()
  description: string;

  @ApiProperty({
    description: 'Detalles adicionales propuestos',
    required: false,
  })
  @IsObject()
  @IsOptional()
  proposed_details?: Record<string, unknown>;
}
