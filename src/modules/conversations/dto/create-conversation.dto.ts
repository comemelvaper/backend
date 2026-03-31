import { IsString, IsNotEmpty } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CreateConversationDto {
  @ApiProperty({ description: 'Asunto de la conversación' })
  @IsString({ message: 'El asunto debe ser texto' })
  @IsNotEmpty({ message: 'El asunto es obligatorio' })
  subject: string;

  @ApiProperty({ description: 'Mensaje inicial de la conversación' })
  @IsString({ message: 'El mensaje debe ser texto' })
  @IsNotEmpty({ message: 'El mensaje es obligatorio' })
  message: string;
}
