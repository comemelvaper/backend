import { Test, TestingModule } from '@nestjs/testing';
import {
  PublicCacheControlInterceptor,
  LongCacheControlInterceptor,
  ShortCacheControlInterceptor,
  NoCacheCacheControlInterceptor,
} from './cache-control.interceptor';
import { ExecutionContext, CallHandler } from '@nestjs/common';
import { of } from 'rxjs';

describe('CacheControlInterceptors', () => {
  const mockResponse = {
    setHeader: jest.fn(),
  };

  const mockCallHandler: CallHandler = {
    handle: jest.fn().mockReturnValue(of('test')),
  };

  const createMockContext = (request: any): ExecutionContext => {
    return {
      switchToHttp: jest.fn().mockReturnValue({
        getRequest: jest.fn().mockReturnValue(request),
        getResponse: jest.fn().mockReturnValue(mockResponse),
      }),
    } as unknown as ExecutionContext;
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('PublicCacheControlInterceptor', () => {
    let interceptor: PublicCacheControlInterceptor;

    beforeEach(async () => {
      const module: TestingModule = await Test.createTestingModule({
        providers: [PublicCacheControlInterceptor],
      }).compile();
      interceptor = module.get<PublicCacheControlInterceptor>(PublicCacheControlInterceptor);
    });

    it('should set no-store if session cookie exists', () => {
      const context = createMockContext({ cookies: { marta_session: 'xyz' } });
      interceptor.intercept(context, mockCallHandler);
      expect(mockResponse.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
    });

    it('should set no-store if authorization header exists', () => {
      const context = createMockContext({ headers: { authorization: 'Bearer xyz' } });
      interceptor.intercept(context, mockCallHandler);
      expect(mockResponse.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
    });

    it('should set public cache if no auth is present', () => {
      const context = createMockContext({ cookies: {}, headers: {} });
      interceptor.intercept(context, mockCallHandler);
      expect(mockResponse.setHeader).toHaveBeenCalledWith(
        'Cache-Control',
        'public, max-age=300, s-maxage=600, stale-while-revalidate=3600',
      );
    });
  });

  describe('LongCacheControlInterceptor', () => {
    let interceptor: LongCacheControlInterceptor;

    beforeEach(async () => {
      const module: TestingModule = await Test.createTestingModule({
        providers: [LongCacheControlInterceptor],
      }).compile();
      interceptor = module.get<LongCacheControlInterceptor>(LongCacheControlInterceptor);
    });

    it('should set long cache header', () => {
      const context = createMockContext({});
      interceptor.intercept(context, mockCallHandler);
      expect(mockResponse.setHeader).toHaveBeenCalledWith(
        'Cache-Control',
        'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400',
      );
    });
  });

  describe('ShortCacheControlInterceptor', () => {
    let interceptor: ShortCacheControlInterceptor;

    beforeEach(async () => {
      const module: TestingModule = await Test.createTestingModule({
        providers: [ShortCacheControlInterceptor],
      }).compile();
      interceptor = module.get<ShortCacheControlInterceptor>(ShortCacheControlInterceptor);
    });

    it('should set short cache header', () => {
      const context = createMockContext({});
      interceptor.intercept(context, mockCallHandler);
      expect(mockResponse.setHeader).toHaveBeenCalledWith(
        'Cache-Control',
        'public, max-age=300, s-maxage=300, stale-while-revalidate=60',
      );
    });
  });

  describe('NoCacheCacheControlInterceptor', () => {
    let interceptor: NoCacheCacheControlInterceptor;

    beforeEach(async () => {
      const module: TestingModule = await Test.createTestingModule({
        providers: [NoCacheCacheControlInterceptor],
      }).compile();
      interceptor = module.get<NoCacheCacheControlInterceptor>(NoCacheCacheControlInterceptor);
    });

    it('should set no-store header', () => {
      const context = createMockContext({});
      interceptor.intercept(context, mockCallHandler);
      expect(mockResponse.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
    });
  });
});
