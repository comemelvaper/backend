import { Reflector } from '@nestjs/core';
import { ImageBucket, IMAGE_BUCKET_KEY } from './image-bucket.decorator';

describe('@ImageBucket decorator', () => {
  const reflector = new Reflector();

  it('sets metadata readable by Reflector.get', () => {
    class TestController {
      handler(): void {}
    }

    // Apply decorator manually (classic MethodDecorator invocation signature)
    const descriptor = Object.getOwnPropertyDescriptor(TestController.prototype, 'handler')!;
    ImageBucket('product-images')(TestController.prototype, 'handler', descriptor);

    const bucket = reflector.get(IMAGE_BUCKET_KEY, TestController.prototype.handler);
    expect(bucket).toBe('product-images');
  });

  it('supports each OptimizableBucket value', () => {
    const buckets: Array<'product-images' | 'review-photos' | 'client-designs' | 'marta-assets'> = [
      'product-images',
      'review-photos',
      'client-designs',
      'marta-assets',
    ];

    for (const bucket of buckets) {
      class Ctrl {
        handler(): void {}
      }
      const desc = Object.getOwnPropertyDescriptor(Ctrl.prototype, 'handler')!;
      ImageBucket(bucket)(Ctrl.prototype, 'handler', desc);

      expect(reflector.get(IMAGE_BUCKET_KEY, Ctrl.prototype.handler)).toBe(bucket);
    }
  });
});
