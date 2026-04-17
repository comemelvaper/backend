import sharp from 'sharp';
import { applyImageProfile, IMAGE_PROFILES } from './image-profiles';

describe('image-profiles', () => {
  let portraitJpg: Buffer;
  let smallPng: Buffer;

  beforeAll(async () => {
    // Portrait 3000x4000 — fake JPG synthesized in-memory (sharp creates deterministic output)
    portraitJpg = await sharp({
      create: {
        width: 3000,
        height: 4000,
        channels: 3,
        background: { r: 180, g: 120, b: 40 },
      },
    })
      .jpeg({ quality: 90 })
      .toBuffer();

    // Small 1000x500 — PNG, used to verify withoutEnlargement
    smallPng = await sharp({
      create: {
        width: 1000,
        height: 500,
        channels: 3,
        background: { r: 80, g: 200, b: 120 },
      },
    })
      .png()
      .toBuffer();
  });

  describe('IMAGE_PROFILES constants', () => {
    it('defines exactly the four optimizable buckets', () => {
      expect(Object.keys(IMAGE_PROFILES).sort()).toEqual(
        ['client-designs', 'marta-assets', 'product-images', 'review-photos'].sort(),
      );
    });

    it('uses webp format and stripExif=true for every profile', () => {
      for (const profile of Object.values(IMAGE_PROFILES)) {
        expect(profile.format).toBe('webp');
        expect(profile.stripExif).toBe(true);
      }
    });
  });

  describe('applyImageProfile', () => {
    it('resizes 3000x4000 JPG under product-images profile preserving aspect ratio (max 1920)', async () => {
      const result = await applyImageProfile(portraitJpg, IMAGE_PROFILES['product-images']);

      // fit:'inside' on 3000x4000 with max 1920 => height becomes 1920, width scaled to preserve ratio
      // aspect 3/4 => width 1440, height 1920
      expect(result.width).toBe(1440);
      expect(result.height).toBe(1920);
      expect(result.bytesIn).toBe(portraitJpg.length);
      expect(result.bytesOut).toBeLessThan(result.bytesIn);

      // Verify output really is webp
      const meta = await sharp(result.buffer).metadata();
      expect(meta.format).toBe('webp');
    });

    it('does NOT upscale small images under review-photos profile (withoutEnlargement)', async () => {
      const result = await applyImageProfile(smallPng, IMAGE_PROFILES['review-photos']);

      // 1000x500 is smaller than max 1600 — must stay 1000x500
      expect(result.width).toBe(1000);
      expect(result.height).toBe(500);

      const meta = await sharp(result.buffer).metadata();
      expect(meta.format).toBe('webp');
    });

    it('rejects a corrupted buffer with a sharp error', async () => {
      const corrupted = Buffer.from([0xde, 0xad, 0xbe, 0xef, 0xca, 0xfe, 0xba, 0xbe]);

      await expect(
        applyImageProfile(corrupted, IMAGE_PROFILES['product-images']),
      ).rejects.toThrow();
    });

    it('returns correct bytesIn/bytesOut aligned with input length and output buffer length', async () => {
      const result = await applyImageProfile(smallPng, IMAGE_PROFILES['marta-assets']);

      expect(result.bytesIn).toBe(smallPng.length);
      expect(result.bytesOut).toBe(result.buffer.length);
    });
  });
});
