import { IsString, IsNotEmpty, IsOptional } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class UpdateOrderStatusDto {
  @ApiProperty({ description: 'Nuevo estado de la orden', example: 'shipped' })
  @IsString()
  @IsNotEmpty({ message: 'El estado es obligatorio' })
  status: string;

  @ApiPropertyOptional({ description: 'Número de seguimiento del envío' })
  @IsOptional()
  @IsString()
  tracking_number?: string;
}
