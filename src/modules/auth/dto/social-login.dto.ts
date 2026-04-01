import { IsString, IsNotEmpty } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class SocialLoginDto {
  @ApiProperty({ description: 'Supabase OAuth access token' })
  @IsString()
  @IsNotEmpty()
  access_token: string;
}
