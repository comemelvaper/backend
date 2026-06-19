import { ExecutionContext, CallHandler, Logger } from '@nestjs/common';
import { of } from 'rxjs';
import { PerformanceInterceptor } from './performance.interceptor';

describe('PerformanceInterceptor', () => {
  let interceptor: PerformanceInterceptor;
  let warnSpy: jest.SpyInstance;

  beforeEach(() => {
    interceptor = new PerformanceInterceptor();
    warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    warnSpy.mockRestore();
    jest.restoreAllMocks();
  });

  it('should be defined', () => {
    expect(interceptor).toBeDefined();
  });

  it('should NOT log if request is fast', (done) => {
    const context = {
      switchToHttp: () => ({
        getRequest: () => ({
          method: 'GET',
          url: '/fast',
        }),
      }),
    } as unknown as ExecutionContext;

    const next = {
      handle: () => of('ok'),
    } as CallHandler;

    // process.hrtime.bigint is used
    // To simulate fast request, we don't need to do much as mock of process.hrtime.bigint
    // will return values that are close.

    interceptor.intercept(context, next).subscribe({
      next: () => {
        expect(warnSpy).not.toHaveBeenCalled();
        done();
      },
    });
  });

  it('should log warning if request is slow', (done) => {
    const context = {
      switchToHttp: () => ({
        getRequest: () => ({
          method: 'POST',
          url: '/slow',
          user: { id: 'u1' },
        }),
      }),
    } as unknown as ExecutionContext;

    const next = {
      handle: () => of('ok'),
    } as CallHandler;

    // Mock process.hrtime.bigint to simulate 1 second duration
    let callCount = 0;
    jest.spyOn(process.hrtime, 'bigint').mockImplementation(() => {
      callCount++;
      return callCount === 1 ? BigInt(0) : BigInt(1_000_000_000); // 1s in ns
    });

    interceptor.intercept(context, next).subscribe({
      next: () => {
        expect(warnSpy).toHaveBeenCalledWith(
          expect.stringContaining('Slow request: POST /slow took 1000ms [userId: u1]'),
        );
        done();
      },
    });
  });
});
