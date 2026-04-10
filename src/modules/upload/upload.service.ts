import {
  Injectable,
  InternalServerErrorException,
  BadRequestException,
} from '@nestjs/common';
import { SupabaseService } from '../../common/supabase/supabase.service';

@Injectable()
export class UploadService {
  constructor(private readonly supabaseService: SupabaseService) {}

  private validateExtension(originalname: string, mimetype: string): void {
    const ext = originalname.split('.').pop()?.toLowerCase();
    const validExts: Record<string, string[]> = {
      'image/jpeg': ['jpg', 'jpeg'],
      'image/png': ['png'],
      'image/webp': ['webp'],
      'image/avif': ['avif'],
    };
    if (!ext || !validExts[mimetype]?.includes(ext)) {
      throw new BadRequestException('File extension does not match MIME type');
    }
  }

  async uploadClientFile(file: Express.Multer.File): Promise<string> {
    this.validateExtension(file.originalname, file.mimetype);
    const client = this.supabaseService.getAdminClient();
    const ext = file.originalname.split('.').pop();
    const fileName = `${Math.random().toString(36).substring(2)}-${Date.now()}.${ext}`;
    const path = `client-designs/${fileName}`;

    const { error } = await client.storage
      .from('client-designs')
      .upload(path, file.buffer, {
        contentType: file.mimetype,
        cacheControl: '31536000',
        upsert: false,
      });

    if (error) {
      throw new InternalServerErrorException(
        `Error al subir archivo de cliente: ${error.message}`,
      );
    }

    return path;
  }

  async uploadBudgetFile(file: Express.Multer.File): Promise<string> {
    this.validateExtension(file.originalname, file.mimetype);
    const client = this.supabaseService.getAdminClient();
    const ext = file.originalname.split('.').pop();
    const fileName = `manual_${Math.random().toString(36).substring(2)}-${Date.now()}.${ext}`;
    const path = `finalized/${fileName}`;

    const { error } = await client.storage
      .from('budgets')
      .upload(path, file.buffer, {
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
    return data.publicUrl;
  }

  async uploadGuestFile(file: Express.Multer.File): Promise<string> {
    this.validateExtension(file.originalname, file.mimetype);
    const client = this.supabaseService.getAdminClient();
    const ext = file.originalname.split('.').pop();
    const fileName = `${Math.random().toString(36).substring(2)}-${Date.now()}.${ext}`;
    const path = `guest-designs/${fileName}`;

    const { error } = await client.storage
      .from('client-designs')
      .upload(path, file.buffer, {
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
    return data.publicUrl;
  }

  async uploadNoteImage(file: Express.Multer.File): Promise<string> {
    this.validateExtension(file.originalname, file.mimetype);
    const client = this.supabaseService.getAdminClient();
    const ext = file.originalname.split('.').pop();
    const fileName = `${crypto.randomUUID()}-${Date.now()}.${ext}`;
    const storagePath = `notes/${fileName}`;

    const { error } = await client.storage
      .from('marta-assets')
      .upload(storagePath, file.buffer, {
        contentType: file.mimetype,
        cacheControl: '31536000',
        upsert: false,
      });

    if (error) {
      throw new InternalServerErrorException(
        `Error al subir imagen de nota: ${error.message}`,
      );
    }

    return `marta-assets/${storagePath}`;
  }

  async uploadReviewPhotos(files: Express.Multer.File[]): Promise<string[]> {
    const client = this.supabaseService.getAdminClient();
    const urls: string[] = [];

    for (const file of files) {
      if (!file) continue;
      this.validateExtension(file.originalname, file.mimetype);
      const ext = file.originalname.split('.').pop();
      const fileName = `${Math.random().toString(36).substring(2)}-${Date.now()}.${ext}`;
      const path = fileName;

      const { error } = await client.storage
        .from('review-photos')
        .upload(path, file.buffer, {
          contentType: file.mimetype,
          cacheControl: '31536000',
          upsert: false,
        });

      if (error) {
        throw new InternalServerErrorException(
          `Error uploading review photo: ${error.message}`,
        );
      }

      const { data } = client.storage.from('review-photos').getPublicUrl(path);
      urls.push(data.publicUrl);
    }

    return urls;
  }
}
