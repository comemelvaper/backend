import { IsOptional, IsString } from 'class-validator';

export class CreateAdminNoteDto {
  @IsOptional()
  @IsString()
  title?: string;

  @IsOptional()
  @IsString()
  content?: string;
}
