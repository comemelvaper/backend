import { Test, TestingModule } from '@nestjs/testing';
import { AllExceptionsFilter } from './all-exceptions.filter';
import { HttpException, HttpStatus } from '@nestjs/common';
import { ArgumentsHost } from '@nestjs/common';
import { getLoggerToken } from 'nestjs-pino';

describe('AllExceptionsFilter', () => {
  let filter: AllExceptionsFilter;
  const mockLogger = {
    error: jest.fn(),
    debug: jest.fn(),
  };

  const mockResponse = {
    status: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
  };

  const mockRequest = {
    method: 'GET',
    url: '/test',
  };

  const mockArgumentsHost = {
    switchToHttp: jest.fn().mockReturnValue({
      getResponse: jest.fn().mockReturnValue(mockResponse),
      getRequest: jest.fn().mockReturnValue(mockRequest),
    }),
  } as unknown as ArgumentsHost;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AllExceptionsFilter,
        { provide: getLoggerToken(AllExceptionsFilter.name), useValue: mockLogger },
      ],
    }).compile();

    filter = module.get<AllExceptionsFilter>(AllExceptionsFilter);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(filter).toBeDefined();
  });

  it('should handle HttpException', () => {
    const status = HttpStatus.BAD_REQUEST;
    const message = 'Bad Request';
    const exception = new HttpException(message, status);

    filter.catch(exception, mockArgumentsHost);

    expect(mockResponse.status).toHaveBeenCalledWith(status);
    expect(mockResponse.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        error: expect.objectContaining({
          message: 'Bad Request',
          code: 'BAD_REQUEST',
        }),
      }),
    );
  });

  it('should handle standard Error (500)', () => {
    const exception = new Error('Unexpected error');

    filter.catch(exception, mockArgumentsHost);

    expect(mockResponse.status).toHaveBeenCalledWith(HttpStatus.INTERNAL_SERVER_ERROR);
    expect(mockResponse.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        error: expect.objectContaining({
          message: 'Ocurrió un error inesperado. Inténtalo de nuevo o contáctanos por WhatsApp.',
          code: 'INTERNAL_ERROR',
        }),
      }),
    );
    expect(mockLogger.error).toHaveBeenCalled();
  });

  it('should handle ValidationPipe array messages', () => {
    const exception = new HttpException(
      { message: ['email must be an email', 'password too short'], statusCode: 400 },
      HttpStatus.BAD_REQUEST,
    );

    filter.catch(exception, mockArgumentsHost);

    expect(mockResponse.json).toHaveBeenCalledWith(
      expect.objectContaining({
        error: expect.objectContaining({
          message: 'email must be an email',
        }),
      }),
    );
  });

  it('should handle specific Postgres foreign key errors (category)', () => {
    const exception = {
      message:
        'update or delete on table "categories" violates foreign key constraint "fk_products_category" on table "products"',
    };

    filter.catch(exception, mockArgumentsHost);

    expect(mockResponse.json).toHaveBeenCalledWith(
      expect.objectContaining({
        error: expect.objectContaining({
          message:
            'No se puede eliminar esta categoría porque tiene productos asociados. Reasigna o elimina los productos primero.',
        }),
      }),
    );
  });

  it('should handle Postgres unique constraint (email)', () => {
    const exception = {
      message: 'duplicate key value violates unique constraint "users_email_key"',
    };

    filter.catch(exception, mockArgumentsHost);

    expect(mockResponse.json).toHaveBeenCalledWith(
      expect.objectContaining({
        error: expect.objectContaining({
          message: 'Este correo electrónico ya está registrado.',
        }),
      }),
    );
  });

  it('should handle Postgrest raw errors by suppressing them', () => {
    const exception = {
      message: 'PGRST204: relation "non_existent" not found',
    };

    filter.catch(exception, mockArgumentsHost);

    expect(mockResponse.json).toHaveBeenCalledWith(
      expect.objectContaining({
        error: expect.objectContaining({
          message: 'Ocurrió un error inesperado. Inténtalo de nuevo o contáctanos por WhatsApp.',
        }),
      }),
    );
  });

  it('should use fallback message for unknown status', () => {
    const exception = new HttpException('Custom error', 418);

    filter.catch(exception, mockArgumentsHost);

    expect(mockResponse.json).toHaveBeenCalledWith(
      expect.objectContaining({
        error: expect.objectContaining({
          code: 'UNKNOWN_ERROR',
        }),
      }),
    );
  });
});
