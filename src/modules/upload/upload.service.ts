import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { SupabaseService } from '../../common/supabase/supabase.service';

@Injectable()
export class UploadService {
  constructor(private readonly supabaseService: SupabaseService) {}

  async uploadClientFile(file: Express.Multer.File): Promise<string> {
    const client = this.supabaseService.getAdminClient();
    const ext = file.originalname.split('.').pop();
    const fileName = `${Math.random().toString(36).substring(2)}-${Date.now()}.${ext}`;
    const path = `client-designs/${fileName}`;

    const { error } = await client.storage
      .from('client-designs')
      .upload(path, file.buffer, {
        contentType: file.mimetype,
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
    const client = this.supabaseService.getAdminClient();
    const ext = file.originalname.split('.').pop();
    const fileName = `manual_${Math.random().toString(36).substring(2)}-${Date.now()}.${ext}`;
    const path = `finalized/${fileName}`;

    const { error } = await client.storage
      .from('budgets')
      .upload(path, file.buffer, {
        contentType: file.mimetype,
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
    const client = this.supabaseService.getAdminClient();
    const ext = file.originalname.split('.').pop();
    const fileName = `${Math.random().toString(36).substring(2)}-${Date.now()}.${ext}`;
    const path = `guest-designs/${fileName}`;

    const { error } = await client.storage
      .from('client-designs')
      .upload(path, file.buffer, {
        contentType: file.mimetype,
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

  async uploadReviewPhotos(files: Express.Multer.File[]): Promise<string[]> {
    const client = this.supabaseService.getAdminClient();
    const urls: string[] = [];

    for (const file of files) {
      if (!file) continue;
      const ext = file.originalname.split('.').pop();
      const fileName = `${Math.random().toString(36).substring(2)}-${Date.now()}.${ext}`;
      const path = `review-photos/${fileName}`;

      const { error } = await client.storage
        .from('client-designs')
        .upload(path, file.buffer, {
          contentType: file.mimetype,
          upsert: false,
        });

      if (error) {
        throw new InternalServerErrorException(
          `Error uploading review photo: ${error.message}`,
        );
      }

      const { data } = client.storage.from('client-designs').getPublicUrl(path);
      urls.push(data.publicUrl);
    }

    return urls;
  }
}
