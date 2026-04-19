import {
  Injectable,
  InternalServerErrorException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { SupabaseService } from '../../common/supabase/supabase.service';
import sharp from 'sharp';

/**
 * @interface UploadResponse
 * @description Standardized response for all upload operations.
 */
export interface UploadResponse {
  path: string;
  url: string;
}

@Injectable()
export class UploadService {
  private readonly logger = new Logger(UploadService.name);

  constructor(private readonly supabaseService: SupabaseService) {}

  /**
   * @private
   * @method validateImageBuffer
   * @description Uses sharp to verify that the buffer is a valid, non-corrupt image.
   * This prevents malicious file uploads that bypass extension checks.
   */
  private async validateImageBuffer(buffer: Buffer): Promise<void> {
    try {
      await sharp(buffer).metadata();
    } catch (error) {
      this.logger.error('Invalid image buffer detected', error);
      throw new BadRequestException('El archivo subido no es una imagen válida o está corrupto');
    }
  }

  private validateExtension(originalname: string, mimetype: string): void {
    const ext = originalname.split('.').pop()?.toLowerCase();
    const validExts: Record<string, string[]> = {
      'image/jpeg': ['jpg', 'jpeg'],
      'image/png': ['png'],
      'image/webp': ['webp'],
      'image/avif': ['avif'],
    };
    if (!ext || !validExts[mimetype]?.includes(ext)) {
      throw new BadRequestException('La extensión del archivo no coincide con el tipo MIME');
    }
  }

  /**
   * @method uploadClientFile
   * @description Uploads a design file for a registered client.
   */
  async uploadClientFile(file: Express.Multer.File): Promise<UploadResponse> {
    this.validateExtension(file.originalname, file.mimetype);
    await this.validateImageBuffer(file.buffer);

    const client = this.supabaseService.getAdminClient();
    const ext = file.originalname.split('.').pop();
    const fileName = `${Math.random().toString(36).substring(2)}-${Date.now()}.${ext}`;
    const path = `client-designs/${fileName}`;

    const { error } = await client.storage.from('client-designs').upload(path, file.buffer, {
      contentType: file.mimetype,
      cacheControl: '31536000',
      upsert: false,
    });

    if (error) {
      throw new InternalServerErrorException(`Error al subir archivo de cliente: ${error.message}`);
    }

    const { data } = client.storage.from('client-designs').getPublicUrl(path);
    return { path, url: data.publicUrl };
  }

  /**
   * @method uploadBudgetFile
   * @description Uploads a finalized budget PDF or image.
   */
  async uploadBudgetFile(file: Express.Multer.File): Promise<UploadResponse> {
    this.validateExtension(file.originalname, file.mimetype);
    // Note: If budget files can be PDFs, sharp validation should be conditional.
    // Assuming budgets here are images/teasers as per current IMAGE_PIPE usage.
    if (file.mimetype.startsWith('image/')) {
      await this.validateImageBuffer(file.buffer);
    }

    const client = this.supabaseService.getAdminClient();
    const ext = file.originalname.split('.').pop();
    const fileName = `manual_${Math.random().toString(36).substring(2)}-${Date.now()}.${ext}`;
    const path = `finalized/${fileName}`;

    const { error } = await client.storage.from('budgets').upload(path, file.buffer, {
      contentType: file.mimetype,
      cacheControl: '31536000',
      upsert: false,
    });

    if (error) {
      throw new InternalServerErrorException(
        `Error al subir archivo de presupuesto: ${error.message}`,
      );
    }

    const { data } = client.storage.from('budgets').getPublicUrl(path);
    return { path, url: data.publicUrl };
  }

  /**
   * @method uploadGuestFile
   * @description Securely proxies guest uploads using AdminClient to bypass RLS while enforcing backend limits.
   */
  async uploadGuestFile(file: Express.Multer.File): Promise<UploadResponse> {
    this.validateExtension(file.originalname, file.mimetype);
    await this.validateImageBuffer(file.buffer);

    const client = this.supabaseService.getAdminClient();
    const ext = file.originalname.split('.').pop();
    const fileName = `${Math.random().toString(36).substring(2)}-${Date.now()}.${ext}`;
    const path = `guest-designs/${fileName}`;

    const { error } = await client.storage.from('client-designs').upload(path, file.buffer, {
      contentType: file.mimetype,
      cacheControl: '31536000',
      upsert: false,
    });

    if (error) {
      throw new InternalServerErrorException(
        `Error al subir archivo de invitado: ${error.message}`,
      );
    }

    const { data } = client.storage.from('client-designs').getPublicUrl(path);
    return { path, url: data.publicUrl };
  }

  /**
   * @method uploadNoteImage
   * @description Uploads an image to the assets bucket for internal notes/content.
   */
  async uploadNoteImage(file: Express.Multer.File): Promise<UploadResponse> {
    this.validateExtension(file.originalname, file.mimetype);
    await this.validateImageBuffer(file.buffer);

    const client = this.supabaseService.getAdminClient();
    const ext = file.originalname.split('.').pop();
    const fileName = `${crypto.randomUUID()}-${Date.now()}.${ext}`;
    const storagePath = `notes/${fileName}`;

    const { error } = await client.storage.from('marta-assets').upload(storagePath, file.buffer, {
      contentType: file.mimetype,
      cacheControl: '31536000',
      upsert: false,
    });

    if (error) {
      throw new InternalServerErrorException(`Error al subir imagen de nota: ${error.message}`);
    }

    const path = `marta-assets/${storagePath}`;
    const { data } = client.storage.from('marta-assets').getPublicUrl(storagePath);
    return { path, url: data.publicUrl };
  }

  /**
   * @method uploadReviewPhotos
   * @description Batch uploads photos for product reviews.
   */
  async uploadReviewPhotos(files: Express.Multer.File[]): Promise<UploadResponse[]> {
    const client = this.supabaseService.getAdminClient();
    const results: UploadResponse[] = [];

    for (const file of files) {
      if (!file) continue;
      this.validateExtension(file.originalname, file.mimetype);
      await this.validateImageBuffer(file.buffer);

      const ext = file.originalname.split('.').pop();
      const fileName = `${Math.random().toString(36).substring(2)}-${Date.now()}.${ext}`;
      const path = fileName;

      const { error } = await client.storage.from('review-photos').upload(path, file.buffer, {
        contentType: file.mimetype,
        cacheControl: '31536000',
        upsert: false,
      });

      if (error) {
        throw new InternalServerErrorException(`Error uploading review photo: ${error.message}`);
      }

      const { data } = client.storage.from('review-photos').getPublicUrl(path);
      results.push({ path, url: data.publicUrl });
    }

    return results;
  }
}
