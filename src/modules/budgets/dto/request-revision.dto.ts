import { IsOptional, IsString, MaxLength } from 'class-validator';

export class RequestRevisionDto {
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  reason?: string;
}
