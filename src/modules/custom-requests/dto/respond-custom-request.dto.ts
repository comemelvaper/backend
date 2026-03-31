import { IsString, IsNotEmpty, IsNumber, Min } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class RespondCustomRequestDto {
  @ApiProperty({ description: 'Respuesta del admin a la solicitud' })
  @IsString({ message: 'La respuesta debe ser texto' })
  @IsNotEmpty({ message: 'La respuesta es obligatoria' })
  admin_response: string;

  @ApiProperty({ description: 'Precio propuesto', minimum: 0 })
  @IsNumber({}, { message: 'El precio propuesto debe ser un número' })
  @Min(0, { message: 'El precio propuesto no puede ser negativo' })
  proposed_price: number;
}
