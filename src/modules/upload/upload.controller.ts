import {
  Controller,
  Post,
  UploadedFile,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
  ParseFilePipe,
  MaxFileSizeValidator,
  FileTypeValidator,
  HttpStatus,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { SupabaseAuthGuard } from '../auth/guards/auth.guard';
import { UploadService, UploadResponse } from './upload.service';
import {
  validateUploadedFile,
  validateUploadedFiles,
} from '../../common/validators/file-upload.validator';
import { ImageBucket } from '../../common/decorators/image-bucket.decorator';
import { ImageOptimizationInterceptor } from '../../common/interceptors/image-optimization.interceptor';

const IMAGE_PIPE = new ParseFilePipe({
  validators: [
    new MaxFileSizeValidator({ maxSize: 10 * 1024 * 1024 }), // 10 MB (client compresses first)
    new FileTypeValidator({ fileType: /^image\/(jpeg|png|webp|avif)$/ }),
  ],
  errorHttpStatusCode: HttpStatus.UNPROCESSABLE_ENTITY,
});

@ApiTags('Upload')
@Controller('upload')
export class UploadController {
  constructor(private readonly uploadService: UploadService) {}

  @Post('client')
  @UseGuards(SupabaseAuthGuard)
  @Throttle({ long: { ttl: 900000, limit: 10 } })
  @UseInterceptors(FileInterceptor('file'), ImageOptimizationInterceptor)
  @ImageBucket('client-designs')
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload a client design file (auth required)' })
  @ApiResponse({
    status: 201,
    description: 'File uploaded, returns storage path and public URL',
  })
  async uploadClientFile(
    @UploadedFile(IMAGE_PIPE) file: Express.Multer.File,
  ): Promise<UploadResponse> {
    validateUploadedFile(file);
    return this.uploadService.uploadClientFile(file);
  }

  @Post('guest')
  @Throttle({ default: { ttl: 900000, limit: 5 } })
  @UseInterceptors(FileInterceptor('file'), ImageOptimizationInterceptor)
  @ImageBucket('client-designs')
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload a guest design file (no auth required)' })
  @ApiResponse({
    status: 201,
    description: 'File uploaded, returns storage path and public URL',
  })
  async uploadGuestFile(
    @UploadedFile(IMAGE_PIPE) file: Express.Multer.File,
  ): Promise<UploadResponse> {
    validateUploadedFile(file);
    return this.uploadService.uploadGuestFile(file);
  }

  @Post('note-image')
  @UseGuards(SupabaseAuthGuard)
  @Throttle({ long: { ttl: 900000, limit: 10 } })
  @UseInterceptors(FileInterceptor('file'), ImageOptimizationInterceptor)
  @ImageBucket('marta-assets')
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Upload a note image (auth required, stored in marta-assets/notes/)',
  })
  @ApiResponse({
    status: 201,
    description: 'File uploaded, returns relative storage path and public URL',
  })
  async uploadNoteImage(
    @UploadedFile(IMAGE_PIPE) file: Express.Multer.File,
  ): Promise<UploadResponse> {
    validateUploadedFile(file);
    return this.uploadService.uploadNoteImage(file);
  }

  @Post('review-photos')
  @UseGuards(SupabaseAuthGuard)
  @Throttle({ long: { ttl: 900000, limit: 10 } })
  @UseInterceptors(FilesInterceptor('photos', 3), ImageOptimizationInterceptor)
  @ImageBucket('review-photos')
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload multiple review photos (max 3)' })
  @ApiResponse({
    status: 201,
    description: 'Files uploaded, returns array of paths and public URLs',
  })
  async uploadReviewPhotos(
    @UploadedFiles(
      new ParseFilePipe({
        validators: [
          new MaxFileSizeValidator({ maxSize: 10 * 1024 * 1024 }), // 10 MB (client compresses first)
          new FileTypeValidator({ fileType: /^image\/(jpeg|png|webp)$/ }),
        ],
        errorHttpStatusCode: HttpStatus.UNPROCESSABLE_ENTITY,
        fileIsRequired: false,
      }),
    )
    files: Express.Multer.File[],
  ): Promise<UploadResponse[]> {
    const defaultFiles = files || [];
    if (defaultFiles.length === 0) throw new BadRequestException('Se requiere al menos una foto');
    validateUploadedFiles(defaultFiles);
    return this.uploadService.uploadReviewPhotos(defaultFiles);
  }
}
