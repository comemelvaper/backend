import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BudgetResponseTokenService } from './budget-response-token.service';
import { SupabaseService } from '../../../common/supabase/supabase.service';

/**
 * Tests para el consumo atómico del token de respuesta del cliente.
 *
 * Cubrimos los 4 caminos de `validateAndConsumeToken`:
 *  1. Token válido → UPDATE retorna fila → OK
 *  2. Token ya consumido (used_at no-NULL) → UPDATE match 0 filas → BadRequest
 *  3. Token expirado → UPDATE match 0 filas → BadRequest
 *  4. Token malformado / inexistente → validación previa o UPDATE 0 filas → BadRequest
 */
describe('BudgetResponseTokenService.validateAndConsumeToken', () => {
  let service: BudgetResponseTokenService;
  let module: TestingModule;
  // Jest mock chain builder: replicates the supabase-js fluent API used in code.
  let mockConfigService: Record<string, jest.Mock>;
  let mockSupabaseService: Record<string, jest.Mock>;

  const validToken = 'a'.repeat(64);

  type MaybeSingleResolver = () => Promise<{ data: unknown; error: unknown }>;

  /** Builds the chain .from().update().eq().is().gt().select().maybeSingle(). */
  const buildClient = (maybeSingleResolver: MaybeSingleResolver): Record<string, unknown> => {
    const chain: Record<string, unknown> = {
      from: jest.fn().mockReturnThis(),
      update: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      is: jest.fn().mockReturnThis(),
      gt: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      maybeSingle: jest.fn().mockImplementation(maybeSingleResolver),
    };
    return chain;
  };

  beforeEach(async () => {
    mockConfigService = {
      get: jest.fn().mockReturnValue(undefined),
    };
    mockSupabaseService = {
      getAdminClient: jest.fn(),
    };
    module = await Test.createTestingModule({
      providers: [
        BudgetResponseTokenService,
        { provide: SupabaseService, useValue: mockSupabaseService },
        { provide: ConfigService, useValue: mockConfigService },
      ],
    }).compile();

    service = module.get<BudgetResponseTokenService>(BudgetResponseTokenService);
  });

  afterEach(async () => {
    await module.close();
  });

  it('consumes a valid token and returns the updated proposal', async () => {
    const updated = {
      id: 'prop-1',
      status: 'accepted',
      accept_token: validToken,
      accept_token_used_at: '2026-04-19T08:00:00.000Z',
    };
    mockSupabaseService['getAdminClient'].mockReturnValue(
      buildClient(async () => ({ data: updated, error: null })),
    );

    const result = await service.validateAndConsumeToken(validToken, 'accepted');

    expect(result).toEqual(updated);
    expect(mockSupabaseService['getAdminClient']).toHaveBeenCalledTimes(1);
  });

  it('throws BadRequest when the token has already been consumed (0 rows match)', async () => {
    mockSupabaseService['getAdminClient'].mockReturnValue(
      buildClient(async () => ({ data: null, error: null })),
    );

    await expect(service.validateAndConsumeToken(validToken, 'accepted')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('throws BadRequest when the token is expired (0 rows match via gt filter)', async () => {
    // La UPDATE con gt(expires_at, now) no encuentra fila → maybeSingle devuelve null.
    mockSupabaseService['getAdminClient'].mockReturnValue(
      buildClient(async () => ({ data: null, error: null })),
    );

    await expect(service.validateAndConsumeToken(validToken, 'rejected')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('throws BadRequest when the token is malformed (short, empty, wrong type)', async () => {
    mockSupabaseService['getAdminClient'].mockReturnValue(
      buildClient(async () => ({ data: null, error: null })),
    );

    await expect(service.validateAndConsumeToken('', 'accepted')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(service.validateAndConsumeToken('short', 'accepted')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('throws InternalServerError when Supabase returns an error', async () => {
    mockSupabaseService['getAdminClient'].mockReturnValue(
      buildClient(async () => ({ data: null, error: { message: 'boom' } })),
    );

    await expect(service.validateAndConsumeToken(validToken, 'accepted')).rejects.toBeInstanceOf(
      InternalServerErrorException,
    );
  });
});
