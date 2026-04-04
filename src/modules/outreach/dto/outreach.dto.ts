import {
  IsString,
  IsOptional,
  IsEmail,
  IsArray,
  IsUUID,
  IsNotEmpty,
  MaxLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateCompanyDto {
  @ApiProperty() @IsString() name: string;
  @ApiPropertyOptional() @IsOptional() @IsEmail() email?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() phone?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() website?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() city?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() province?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() sector?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() description?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() notes?: string;
}

export class ImportCompaniesDto {
  @ApiProperty({ type: [CreateCompanyDto] })
  @IsArray()
  companies: CreateCompanyDto[];
}

export class LaunchCampaignDto {
  @ApiProperty() @IsString() name: string;
  @ApiProperty() @IsString() subject: string;
  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  companyIds?: string[];

  @ApiPropertyOptional({
    description:
      'HTML personalizado para el cuerpo del email. Si se omite, se genera con IA.',
    maxLength: 100000,
  })
  @IsOptional()
  @IsNotEmpty()
  @MaxLength(100000)
  htmlContent?: string;
}
