import { PartialType } from '@nestjs/swagger';
import { CreateAdminNoteDto } from './create-admin-note.dto';

export class UpdateAdminNoteDto extends PartialType(CreateAdminNoteDto) {}
