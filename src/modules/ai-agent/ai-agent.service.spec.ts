import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { AiAgentService } from './ai-agent.service';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { NotificationsService } from '../notifications/notifications.service';

describe('AiAgentService', () => {
  let service: AiAgentService;
  let module: TestingModule;
  let mockSupabaseService: Record<string, jest.Mock>;
  let mockNotifications: Record<string, jest.Mock>;
  let mockConfigService: Record<string, jest.Mock>;

  const buildMockAdminClient = (
    overrides: Record<string, unknown> = {},
  ): Record<string, jest.Mock> => {
    const chain: Record<string, jest.Mock> = {
      from: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      insert: jest.fn().mockReturnThis(),
      update: jest.fn().mockReturnThis(),
      delete: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      lt: jest.fn().mockReturnThis(),
      ilike: jest.fn().mockReturnThis(),
      maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
      single: jest.fn().mockResolvedValue({ data: null, error: null }),
      ...overrides,
    };
    return chain;
  };

  beforeEach(async () => {
    jest.useFakeTimers({ legacyFakeTimers: true });

    mockConfigService = {
      get: jest.fn().mockImplementation((key: string) => {
        if (key === 'ANTHROPIC_API_KEY') return null; // disabled by default
        return null;
      }),
    };

    mockSupabaseService = {
      getClient: jest.fn(),
      getAdminClient: jest.fn().mockReturnValue(buildMockAdminClient()),
    };

    mockNotifications = {
      sendAdminNotification: jest.fn().mockResolvedValue(undefined),
      sendAdminNewChat: jest.fn().mockResolvedValue(undefined),
    };

    module = await Test.createTestingModule({
      providers: [
        AiAgentService,
        { provide: ConfigService, useValue: mockConfigService },
        { provide: SupabaseService, useValue: mockSupabaseService },
        { provide: NotificationsService, useValue: mockNotifications },
      ],
    }).compile();

    service = module.get<AiAgentService>(AiAgentService);
  });

  afterEach(async () => {
    jest.useRealTimers();
    await module.close();
  });

  it('deberia estar definido', () => {
    expect(service).toBeDefined();
  });

  describe('chat()', () => {
    it('deberia devolver mensaje de fallback cuando Anthropic no esta configurado', async () => {
      const result = await service.chat('session-1', 'Hola');

      expect(result.answer).toContain('chatbot no esta configurado');
      expect(result.suggestions).toEqual([]);
    });
  });

  describe('clearSession()', () => {
    it('deberia eliminar la sesion de la base de datos', async () => {
      const mockClient = buildMockAdminClient();
      mockSupabaseService.getAdminClient.mockReturnValue(mockClient);

      await service.clearSession('session-1');

      expect(mockClient.from).toHaveBeenCalledWith('chat_sessions');
      expect(mockClient.delete).toHaveBeenCalled();
      expect(mockClient.eq).toHaveBeenCalledWith('id', 'session-1');
    });
  });
});

describe('AiAgentService (con Anthropic mock)', () => {
  let service: AiAgentService;
  let module: TestingModule;
  let mockSupabaseService: Record<string, jest.Mock>;
  let mockNotifications: Record<string, jest.Mock>;

  const buildMockAdminClient = (
    overrides: Record<string, unknown> = {},
  ): Record<string, jest.Mock> => {
    const chain: Record<string, jest.Mock> = {
      from: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      insert: jest.fn().mockReturnThis(),
      update: jest.fn().mockReturnThis(),
      delete: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      lt: jest.fn().mockReturnThis(),
      ilike: jest.fn().mockReturnThis(),
      maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
      single: jest.fn().mockResolvedValue({ data: null, error: null }),
      ...overrides,
    };
    return chain;
  };

  beforeEach(async () => {
    jest.useFakeTimers({ legacyFakeTimers: true });

    mockSupabaseService = {
      getClient: jest.fn(),
      getAdminClient: jest.fn().mockReturnValue(buildMockAdminClient()),
    };

    mockNotifications = {
      sendAdminNotification: jest.fn().mockResolvedValue(undefined),
      sendAdminNewChat: jest.fn().mockResolvedValue(undefined),
    };

    module = await Test.createTestingModule({
      providers: [
        AiAgentService,
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn().mockImplementation((key: string) => {
              if (key === 'ANTHROPIC_API_KEY') return 'sk-ant-test-key';
              return null;
            }),
          },
        },
        { provide: SupabaseService, useValue: mockSupabaseService },
        { provide: NotificationsService, useValue: mockNotifications },
      ],
    }).compile();

    service = module.get<AiAgentService>(AiAgentService);
  });

  afterEach(async () => {
    jest.useRealTimers();
    await module.close();
  });

  describe('loadOrCreateSession (via chat)', () => {
    it('deberia crear una nueva sesion cuando no existe en la DB', async () => {
      const mockClient = buildMockAdminClient({
        maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
        insert: jest.fn().mockReturnThis(),
        single: jest.fn().mockResolvedValue({ data: null, error: null }),
      });
      // insert returns { error: null }
      mockClient.insert.mockReturnValue({
        error: null,
      });

      mockSupabaseService.getAdminClient.mockReturnValue(mockClient);

      // chat will fail at Anthropic call since we have a fake key, but loadOrCreateSession should succeed
      // We mock the anthropic messages.create to get a real response
      const anthropicMock = {
        messages: {
          create: jest.fn().mockResolvedValue({
            stop_reason: 'end_turn',
            content: [{ type: 'text', text: 'Hola, ¿en qué puedo ayudarte?' }],
          }),
        },
      };
      // Access private field
      (service as unknown as { anthropic: typeof anthropicMock }).anthropic =
        anthropicMock;

      const mockClientForUpdate = buildMockAdminClient();
      // After loading session, chat will call saveSession which uses getAdminClient again
      let callCount = 0;
      mockSupabaseService.getAdminClient.mockImplementation(() => {
        callCount++;
        if (callCount === 1) return mockClient; // loadOrCreateSession
        return mockClientForUpdate; // saveSession and others
      });

      const result = await service.chat('new-session-id', 'Hola');

      expect(result.answer).toBe('Hola, ¿en qué puedo ayudarte?');
      expect(result.suggestions).toBeDefined();
    });

    it('deberia cargar una sesion existente desde la DB', async () => {
      const existingSession = {
        id: 'existing-session',
        messages: [{ role: 'user', content: 'Previo' }],
        client_name: 'Juan',
        client_email: 'juan@test.com',
        notified_admin: true,
        created_at: new Date().toISOString(),
        last_activity: new Date().toISOString(),
      };

      const mockClient = buildMockAdminClient({
        maybeSingle: jest
          .fn()
          .mockResolvedValue({ data: existingSession, error: null }),
      });
      mockSupabaseService.getAdminClient.mockReturnValue(mockClient);

      // Mock anthropic
      const anthropicMock = {
        messages: {
          create: jest.fn().mockResolvedValue({
            stop_reason: 'end_turn',
            content: [{ type: 'text', text: 'Continuemos.' }],
          }),
        },
      };
      (service as unknown as { anthropic: typeof anthropicMock }).anthropic =
        anthropicMock;

      const result = await service.chat('existing-session', 'Otra pregunta');

      expect(result.answer).toBe('Continuemos.');
      // Should have sent messages including the previous one
      const createCall = anthropicMock.messages.create.mock.calls[0][0];
      expect(createCall.messages.length).toBeGreaterThanOrEqual(2);
    });
  });

  describe('chat() con error de Anthropic', () => {
    it('deberia devolver mensaje de fallback cuando Anthropic falla', async () => {
      const mockClient = buildMockAdminClient({
        maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
        insert: jest.fn().mockReturnValue({ error: null }),
      });
      mockSupabaseService.getAdminClient.mockReturnValue(mockClient);

      const anthropicMock = {
        messages: {
          create: jest.fn().mockRejectedValue(new Error('API rate limit')),
        },
      };
      (service as unknown as { anthropic: typeof anthropicMock }).anthropic =
        anthropicMock;

      const result = await service.chat('session-err', 'Hola');

      expect(result.answer).toContain('hubo un error');
      expect(result.answer).toContain('WhatsApp');
      expect(result.suggestions).toEqual([]);
    });

    it('deberia notificar al admin cuando Anthropic falla', async () => {
      const mockClient = buildMockAdminClient({
        maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
        insert: jest.fn().mockReturnValue({ error: null }),
      });
      mockSupabaseService.getAdminClient.mockReturnValue(mockClient);

      const anthropicMock = {
        messages: {
          create: jest.fn().mockRejectedValue(new Error('API rate limit')),
        },
      };
      (service as unknown as { anthropic: typeof anthropicMock }).anthropic =
        anthropicMock;

      await service.chat('session-err', 'Mi consulta');

      expect(mockNotifications.sendAdminNotification).toHaveBeenCalledWith(
        expect.stringContaining('Mi consulta'),
      );
    });
  });

  describe('chat() con tool execution', () => {
    it('deberia ejecutar tools y devolver respuesta final', async () => {
      const mockClient = buildMockAdminClient({
        maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
        insert: jest.fn().mockReturnValue({ error: null }),
        or: jest.fn().mockReturnThis(),
        order: jest.fn().mockReturnThis(),
        limit: jest.fn().mockResolvedValue({
          data: [
            {
              name: 'Taza personalizada',
              price: 15,
              slug: 'taza',
              category: 'tazas',
              images: [],
            },
          ],
          error: null,
        }),
      });
      mockSupabaseService.getAdminClient.mockReturnValue(mockClient);

      let callIndex = 0;
      const anthropicMock = {
        messages: {
          create: jest.fn().mockImplementation(() => {
            callIndex++;
            if (callIndex === 1) {
              // First call: tool_use
              return Promise.resolve({
                stop_reason: 'tool_use',
                content: [
                  {
                    type: 'tool_use',
                    id: 'tool-1',
                    name: 'search_products',
                    input: { query: 'tazas' },
                  },
                ],
              });
            }
            // Second call: final text response
            return Promise.resolve({
              stop_reason: 'end_turn',
              content: [
                {
                  type: 'text',
                  text: 'Encontré tazas personalizadas a 15 EUR.',
                },
              ],
            });
          }),
        },
      };
      (service as unknown as { anthropic: typeof anthropicMock }).anthropic =
        anthropicMock;

      const result = await service.chat('session-tools', 'Buscame tazas');

      expect(result.answer).toContain('tazas');
      expect(anthropicMock.messages.create).toHaveBeenCalledTimes(2);
    });
  });
});
