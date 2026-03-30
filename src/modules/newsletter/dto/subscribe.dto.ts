import { IsEmail, IsOptional, IsString, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class SubscribeDto {
  @ApiProperty({ description: 'Email del suscriptor' })
  @IsEmail()
  email!: string;

  @ApiPropertyOptional({ description: 'Nombre completo del suscriptor' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  fullName?: string;
}

export class UnsubscribeDto {
  @ApiProperty({ description: 'Email para desuscribirse' })
  @IsEmail()
  email!: string;
}
