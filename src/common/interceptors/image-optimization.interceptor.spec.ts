import { BadRequestException, ExecutionContext, CallHandler } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { of } from 'rxjs';
import sharp from 'sharp';
import { IMAGE_BUCKET_KEY } from '../decorators/image-bucket.decorator';
import { ImageOptimizationInterceptor } from './image-optimization.interceptor';

type MulterFile = Express.Multer.File;
type RequestShape = {
  file?: MulterFile;
  files?: MulterFile[] | Record<string, MulterFile[]>;
};

function makeExecutionContext(req: RequestShape): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: <T>(): T => req as unknown as T,
      getResponse: <T>(): T => ({}) as T,
      getNext: <T>(): T => (() => undefined) as unknown as T,
    }),
    getHandler: () => (() => undefined) as unknown as (...args: unknown[]) => unknown,
    getClass: () => class {} as never,
    getArgs: <T extends Array<unknown>>() => [] as unknown as T,
    getArgByIndex: <T>() => undefined as unknown as T,
    switchToRpc: () => ({}) as never,
    switchToWs: () => ({}) as never,
    getType: <T extends string>() => 'http' as T,
  };
}

function makeCallHandler(): CallHandler {
  return { handle: () => of('next-handle-called') };
}

async function makeJpegBuffer(width: number, height: number): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 3, background: { r: 200, g: 100, b: 50 } },
  })
    .jpeg({ quality: 90 })
    .toBuffer();
}

function makeFile(buffer: Buffer, name = 'photo.jpg', mimetype = 'image/jpeg'): MulterFile {
  return {
    fieldname: 'file',
    originalname: name,
    encoding: '7bit',
    mimetype,
    size: buffer.length,
    buffer,
    stream: undefined as never,
    destination: '',
    filename: name,
    path: '',
  };
}

describe('ImageOptimizationInterceptor', () => {
  let reflector: Reflector;
  let configService: ConfigService;

  beforeEach(() => {
    reflector = new Reflector();
    jest.spyOn(reflector, 'get');

    configService = new ConfigService({});
    jest.spyOn(configService, 'get');
  });

  function mockBucket(bucket: string | undefined): void {
    (reflector.get as jest.Mock).mockReturnValue(bucket);
  }

  function mockFlag(value: string): void {
    (configService.get as jest.Mock).mockReturnValue(value);
  }

  it('optimizes a single file on req.file and mutates buffer/mimetype/originalname', async () => {
    mockBucket('product-images');
    mockFlag('true');

    const jpegBuffer = await makeJpegBuffer(2400, 3200);
    const file = makeFile(jpegBuffer, 'shot.jpg', 'image/jpeg');
    const req: RequestShape = { file };

    const interceptor = new ImageOptimizationInterceptor(reflector, configService);
    const obs = await interceptor.intercept(makeExecutionContext(req), makeCallHandler());
    await obs.toPromise();

    expect(file.mimetype).toBe('image/webp');
    expect(file.originalname).toBe('shot.webp');
    expect(file.size).toBe(file.buffer.length);
    expect(file.buffer).not.toEqual(jpegBuffer);
  });

  it('optimizes multiple files on req.files (array shape from FilesInterceptor)', async () => {
    mockBucket('review-photos');
    mockFlag('true');

    const buf1 = await makeJpegBuffer(1800, 2400);
    const buf2 = await makeJpegBuffer(1200, 1600);
    const files = [makeFile(buf1, 'a.jpg'), makeFile(buf2, 'b.jpg')];
    const req: RequestShape = { files };

    const interceptor = new ImageOptimizationInterceptor(reflector, configService);
    const obs = await interceptor.intercept(makeExecutionContext(req), makeCallHandler());
    await obs.toPromise();

    for (const f of files) {
      expect(f.mimetype).toBe('image/webp');
      expect(f.originalname.endsWith('.webp')).toBe(true);
    }
  });

  it('passes through when no @ImageBucket decorator is present (reflector returns undefined)', async () => {
    mockBucket(undefined);
    mockFlag('true');

    const buf = await makeJpegBuffer(1200, 1600);
    const file = makeFile(buf, 'unmarked.jpg');
    const originalBufferRef = file.buffer;
    const req: RequestShape = { file };

    const interceptor = new ImageOptimizationInterceptor(reflector, configService);
    const obs = await interceptor.intercept(makeExecutionContext(req), makeCallHandler());
    await obs.toPromise();

    expect(file.buffer).toBe(originalBufferRef);
    expect(file.mimetype).toBe('image/jpeg');
    expect(file.originalname).toBe('unmarked.jpg');
  });

  it('passes through when feature flag IMAGE_OPTIMIZATION_ENABLED=false', async () => {
    mockBucket('product-images');
    mockFlag('false');

    const buf = await makeJpegBuffer(1200, 1600);
    const file = makeFile(buf, 'flag-off.jpg');
    const originalBuffer = file.buffer;
    const req: RequestShape = { file };

    const interceptor = new ImageOptimizationInterceptor(reflector, configService);
    const obs = await interceptor.intercept(makeExecutionContext(req), makeCallHandler());
    await obs.toPromise();

    expect(file.buffer).toBe(originalBuffer);
    expect(file.mimetype).toBe('image/jpeg');
  });

  it('throws BadRequestException when sharp fails on a corrupted buffer', async () => {
    mockBucket('product-images');
    mockFlag('true');

    const file = makeFile(Buffer.from([0xde, 0xad, 0xbe, 0xef]), 'bogus.jpg', 'image/jpeg');
    const req: RequestShape = { file };

    const interceptor = new ImageOptimizationInterceptor(reflector, configService);

    await expect(
      interceptor.intercept(makeExecutionContext(req), makeCallHandler()),
    ).rejects.toThrow(BadRequestException);
  });

  it('returns passthrough when request has no files (zero-file case)', async () => {
    mockBucket('product-images');
    mockFlag('true');

    const req: RequestShape = {};

    const interceptor = new ImageOptimizationInterceptor(reflector, configService);
    const obs = await interceptor.intercept(makeExecutionContext(req), makeCallHandler());
    const result = await obs.toPromise();

    expect(result).toBe('next-handle-called');
  });
});
