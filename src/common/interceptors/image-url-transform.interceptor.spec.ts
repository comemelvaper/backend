import { ExecutionContext, CallHandler } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { of } from 'rxjs';
import { ImageUrlTransformInterceptor } from './image-url-transform.interceptor';

describe('ImageUrlTransformInterceptor', () => {
  let interceptor: ImageUrlTransformInterceptor;
  let configService: ConfigService;

  beforeEach(() => {
    configService = {
      getOrThrow: jest.fn().mockReturnValue('https://xyz.supabase.co'),
    } as any;
    interceptor = new ImageUrlTransformInterceptor(configService);
  });

  it('should be defined', () => {
    expect(interceptor).toBeDefined();
  });

  it('should transform object URLs', (done) => {
    const data = {
      image: 'https://xyz.supabase.co/storage/v1/object/public/bucket/path/to/img.jpg',
      other: 'plain string',
    };

    const context = {} as ExecutionContext;
    const next = { handle: () => of(data) } as CallHandler;

    interceptor.intercept(context, next).subscribe((res: any) => {
      expect(res.image).toBe('bucket/path/to/img.jpg');
      expect(res.other).toBe('plain string');
      done();
    });
  });

  it('should transform render URLs and strip query params', (done) => {
    const data = {
      thumb:
        'https://xyz.supabase.co/storage/v1/render/image/public/bucket/img.webp?width=100&height=100',
    };

    const context = {} as ExecutionContext;
    const next = { handle: () => of(data) } as CallHandler;

    interceptor.intercept(context, next).subscribe((res: any) => {
      expect(res.thumb).toBe('bucket/img.webp');
      done();
    });
  });

  it('should skip PDF URLs', (done) => {
    const data = {
      doc: 'https://xyz.supabase.co/storage/v1/object/public/docs/report.pdf',
    };

    const context = {} as ExecutionContext;
    const next = { handle: () => of(data) } as CallHandler;

    interceptor.intercept(context, next).subscribe((res: any) => {
      expect(res.doc).toBe('https://xyz.supabase.co/storage/v1/object/public/docs/report.pdf');
      done();
    });
  });

  it('should handle nested objects and arrays', (done) => {
    const data = {
      items: [
        { img: 'https://xyz.supabase.co/storage/v1/object/public/b/i1.jpg' },
        { img: 'https://xyz.supabase.co/storage/v1/object/public/b/i2.jpg' },
      ],
      nested: {
        deep: 'https://xyz.supabase.co/storage/v1/object/public/b/i3.jpg',
      },
    };

    const context = {} as ExecutionContext;
    const next = { handle: () => of(data) } as CallHandler;

    interceptor.intercept(context, next).subscribe((res: any) => {
      expect(res.items[0].img).toBe('b/i1.jpg');
      expect(res.items[1].img).toBe('b/i2.jpg');
      expect(res.nested.deep).toBe('b/i3.jpg');
      done();
    });
  });

  it('should respect MAX_DEPTH', (done) => {
    // Create a very deep object
    const deep: any = { a: {} };
    let current = deep.a;
    for (let i = 0; i < 15; i++) {
      current.a = {};
      current = current.a;
    }
    current.img = 'https://xyz.supabase.co/storage/v1/object/public/b/i.jpg';

    const context = {} as ExecutionContext;
    const next = { handle: () => of(deep) } as CallHandler;

    interceptor.intercept(context, next).subscribe((res: any) => {
      // Find the img at depth 16 (root is 0, so level 16 is root -> a -> a ... -> img)
      let check = res.a;
      for (let i = 0; i < 15; i++) {
        check = check.a;
      }
      // Should NOT be transformed because depth > 10
      expect(check.img).toBe('https://xyz.supabase.co/storage/v1/object/public/b/i.jpg');
      done();
    });
  });
});
