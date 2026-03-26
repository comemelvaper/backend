import {
  Controller,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiConsumes,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { SupabaseAuthGuard } from '../auth/guards/auth.guard';
import { UploadService } from './upload.service';

@ApiTags('Upload')
@Controller('upload')
export class UploadController {
  constructor(private readonly uploadService: UploadService) {}

  @Post('client')
  @UseGuards(SupabaseAuthGuard)
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload a client design file (auth required)' })
  @ApiResponse({
    status: 201,
    description: 'File uploaded, returns storage path',
  })
  async uploadClientFile(
    @UploadedFile() file: Express.Multer.File,
  ): Promise<{ path: string }> {
    const path = await this.uploadService.uploadClientFile(file);
    return { path };
  }

  @Post('guest')
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload a guest design file (no auth required)' })
  @ApiResponse({
    status: 201,
    description: 'File uploaded, returns public URL',
  })
  async uploadGuestFile(
    @UploadedFile() file: Express.Multer.File,
  ): Promise<{ url: string }> {
    const url = await this.uploadService.uploadGuestFile(file);
    return { url };
  }
}
