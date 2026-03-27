import { PartialType } from '@nestjs/swagger';
import { CreateSpecialEventDto } from './create-special-event.dto';

export class UpdateSpecialEventDto extends PartialType(CreateSpecialEventDto) {}
