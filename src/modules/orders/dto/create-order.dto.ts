import {
  IsString,
  IsEmail,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsArray,
  IsBoolean,
  IsUrl,
  IsUUID,
  ValidateNested,
  IsPhoneNumber,
  Min,
  MaxLength,
  IsDateString,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

class CreateOrderItemDto {
  @ApiProperty({ description: 'ID del producto' })
  @IsString({ message: 'El ID del producto debe ser texto' })
  @IsNotEmpty({ message: 'El ID del producto es obligatorio' })
  productId: string;

  @ApiProperty({ description: 'Cantidad', minimum: 1 })
  @IsNumber({}, { message: 'La cantidad debe ser un número' })
  @Min(1, { message: 'La cantidad mínima es 1' })
  quantity: number;
}

class AddressDto {
  @ApiProperty({ description: 'Calle y número' })
  @IsString({ message: 'La calle debe ser texto' })
  @IsNotEmpty({ message: 'La calle es obligatoria' })
  street: string;

  @ApiProperty({ description: 'Ciudad' })
  @IsString({ message: 'La ciudad debe ser texto' })
  @IsNotEmpty({ message: 'La ciudad es obligatoria' })
  city: string;

  @ApiProperty({ description: 'Código postal' })
  @IsString({ message: 'El código postal debe ser texto' })
  @IsNotEmpty({ message: 'El código postal es obligatorio' })
  postalCode: string;

  @ApiProperty({ description: 'País' })
  @IsString({ message: 'El país debe ser texto' })
  @IsNotEmpty({ message: 'El país es obligatorio' })
  country: string;
}

export class CreateOrderDto {
  @ApiProperty({ description: 'Nombre del comprador' })
  @IsString({ message: 'El nombre debe ser texto' })
  @IsNotEmpty({ message: 'El nombre es obligatorio' })
  firstName: string;

  @ApiProperty({ description: 'Apellido del comprador' })
  @IsString({ message: 'El apellido debe ser texto' })
  @IsNotEmpty({ message: 'El apellido es obligatorio' })
  lastName: string;

  @ApiProperty({
    example: 'user@example.com',
    description: 'Email de contacto',
  })
  @IsEmail({}, { message: 'El email no es válido' })
  email: string;

  @ApiProperty({ description: 'Teléfono de contacto' })
  @IsString({ message: 'El teléfono debe ser texto' })
  @IsNotEmpty({ message: 'El teléfono es obligatorio' })
  phone: string;

  @ApiProperty({ description: 'Dirección de envío (texto simple)' })
  @IsString({ message: 'La dirección debe ser texto' })
  @IsNotEmpty({ message: 'La dirección es obligatoria' })
  address: string;

  @ApiProperty({ description: 'Items del pedido', type: [CreateOrderItemDto] })
  @IsArray({ message: 'Los items deben ser un array' })
  @ValidateNested({ each: true })
  @Type(() => CreateOrderItemDto)
  items: CreateOrderItemDto[];

  @ApiPropertyOptional({ description: 'Notas del cliente para el pedido' })
  @IsOptional()
  @IsString({ message: 'Las notas deben ser texto' })
  notes?: string;

  @ApiPropertyOptional({ description: 'Código de cupón de descuento' })
  @IsOptional()
  @IsString({ message: 'El código de cupón debe ser texto' })
  couponCode?: string;

  @ApiPropertyOptional({
    description: 'Dirección de facturación (JSONB)',
    type: AddressDto,
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => AddressDto)
  billingAddress?: AddressDto;

  @ApiPropertyOptional({
    description: 'Dirección de envío estructurada (JSONB)',
    type: AddressDto,
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => AddressDto)
  shippingAddress?: AddressDto;

  @ApiPropertyOptional({
    description: 'Mensaje de regalo (máx. 200 caracteres)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  gift_message?: string;
  @ApiPropertyOptional({
    description: 'Booleano que indica si se pagó opción de regalo VIP',
  })
  @IsOptional()
  @IsBoolean()
  wants_gift_wrap?: boolean;

  @ApiPropertyOptional({
    description: 'Enlace al video del QR multimedia',
  })
  @IsOptional()
  @IsUrl({}, { message: 'multimedia_qr_url debe ser una URL válida' })
  multimedia_qr_url?: string;

  @ApiPropertyOptional({
    description:
      'Teléfono del destinatario para notificación por WhatsApp (formato E.164)',
    example: '+34600000000',
  })
  @IsOptional()
  @IsPhoneNumber()
  whatsapp_recipient_phone?: string;

  @ApiPropertyOptional({
    description:
      'Fecha de entrega solicitada por el cliente (ISO date, ej. 2026-04-10)',
    example: '2026-04-10',
  })
  @IsOptional()
  @IsDateString()
  requested_delivery_date?: string;

  @ApiPropertyOptional({
    description:
      'Indica si el cliente desea envoltorio de regalo básico (+€1.50)',
  })
  @IsOptional()
  @IsBoolean()
  gift_wrap?: boolean;

  @ApiPropertyOptional({
    description:
      'Clave de idempotencia (UUID v4). Si se omite, el servidor genera una automáticamente. Enviar el mismo UUID evita crear órdenes duplicadas ante reintentos.',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @IsOptional()
  @IsUUID(4, { message: 'idempotency_key debe ser un UUID v4 válido' })
  idempotency_key?: string;
}
