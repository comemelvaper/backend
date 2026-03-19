import { IsString, IsNotEmpty } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class PaymentIntentDto {
  @ApiProperty({ description: 'ID de la orden para generar el PaymentIntent' })
  @IsString()
  @IsNotEmpty({ message: 'El ID de la orden es obligatorio' })
  orderId: string;
}
