import { BadRequestException } from '@nestjs/common';

/**
 * Whitelist de tipos MIME permitidos para uploads.
 * Solo imágenes web seguras + PDF para documentos.
 */
export const ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
  'application/pdf',
  'image/svg+xml',
];

/**
 * Whitelist de extensiones permitidas (case-insensitive).
 */
export const ALLOWED_EXTENSIONS = [
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
  '.avif',
  '.pdf',
  '.svg',
];

/**
 * Tamaño máximo por archivo (10MB).
 */
export const MAX_FILE_SIZE = 10 * 1024 * 1024;

/**
 * Valida un archivo subido contra whitelist de MIME y extensión.
 *
 * Esta validación es defensa en profundidad: complementa los `ParseFilePipe`
 * con `FileTypeValidator` y `MaxFileSizeValidator` que ya existen en los
 * controllers — pero añade chequeo de extensión por nombre original, que
 * el pipe nativo no realiza.
 *
 * @throws BadRequestException si el archivo no pasa la validación.
 */
export function validateUploadedFile(file: Express.Multer.File): void {
  if (!file) {
    throw new BadRequestException('No se recibió ningún archivo');
  }

  const ext = file.originalname.toLowerCase().match(/\.[^.]+$/)?.[0];
  if (!ext || !ALLOWED_EXTENSIONS.includes(ext)) {
    throw new BadRequestException(
      `Extensión no permitida. Permitidas: ${ALLOWED_EXTENSIONS.join(', ')}`,
    );
  }

  if (!ALLOWED_MIME_TYPES.includes(file.mimetype)) {
    throw new BadRequestException(`Tipo MIME no permitido: ${file.mimetype}`);
  }

  if (file.size > MAX_FILE_SIZE) {
    throw new BadRequestException(
      `Archivo demasiado grande (máximo ${MAX_FILE_SIZE / 1024 / 1024}MB)`,
    );
  }
}

/**
 * Valida múltiples archivos subidos (`FilesInterceptor`).
 */
export function validateUploadedFiles(files: Express.Multer.File[]): void {
  if (!files || files.length === 0) {
    throw new BadRequestException('No se recibió ningún archivo');
  }
  for (const file of files) {
    validateUploadedFile(file);
  }
}
