import { ExecutionContext, CallHandler, Logger } from '@nestjs/common';
import { of } from 'rxjs';
import { AuditInterceptor } from './audit.interceptor';

describe('AuditInterceptor', () => {
  let interceptor: AuditInterceptor;
  let loggerSpy: jest.SpyInstance;

  beforeEach(() => {
    interceptor = new AuditInterceptor();
    loggerSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    loggerSpy.mockRestore();
  });

  it('should be defined', () => {
    expect(interceptor).toBeDefined();
  });

  it('should skip GET methods', (done) => {
    const context = {
      switchToHttp: () => ({
        getRequest: () => ({
          method: 'GET',
          url: '/test',
        }),
      }),
    } as unknown as ExecutionContext;

    const next = {
      handle: () => of('test-response'),
    } as CallHandler;

    interceptor.intercept(context, next).subscribe({
      next: (res) => {
        expect(res).toBe('test-response');
        expect(loggerSpy).not.toHaveBeenCalled();
        done();
      },
    });
  });

  it('should log POST methods with userId', (done) => {
    const context = {
      switchToHttp: () => ({
        getRequest: () => ({
          method: 'POST',
          url: '/admin/update',
          user: { id: 'user-123' },
        }),
      }),
    } as unknown as ExecutionContext;

    const next = {
      handle: () => of('ok'),
    } as CallHandler;

    interceptor.intercept(context, next).subscribe({
      next: () => {
        expect(loggerSpy).toHaveBeenCalledWith(
          expect.stringContaining('| user-123 | POST /admin/update'),
        );
        done();
      },
    });
  });

  it('should log DELETE methods as anonymous if no user', (done) => {
    const context = {
      switchToHttp: () => ({
        getRequest: () => ({
          method: 'DELETE',
          url: '/admin/item',
        }),
      }),
    } as unknown as ExecutionContext;

    const next = {
      handle: () => of('ok'),
    } as CallHandler;

    interceptor.intercept(context, next).subscribe({
      next: () => {
        expect(loggerSpy).toHaveBeenCalledWith(
          expect.stringContaining('| anonymous | DELETE /admin/item'),
        );
        done();
      },
    });
  });
});
