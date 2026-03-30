import { IsString, IsNotEmpty, MaxLength } from 'class-validator';

export class ChatDto {
  @IsString()
  @IsNotEmpty({ message: 'La consulta no puede estar vacía' })
  @MaxLength(2000, {
    message: 'La consulta es demasiado larga (máx 2000 caracteres)',
  })
  query: string;

  @IsString()
  @IsNotEmpty()
  sessionId: string;
}
