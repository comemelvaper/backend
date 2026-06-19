import { Test, TestingModule } from '@nestjs/testing';
import { getLoggerToken } from 'nestjs-pino';
import { AiSessionService } from './ai-session.service';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { NotificationsService } from '../notifications/notifications.service';
import type { ChatSession, ConversationMessage } from './ai-tools.service';

interface SupabaseServiceMock {
  getAdminClient: jest.Mock;
}

interface NotificationsServiceMock {
  sendAdminNotification: jest.Mock;
}

describe('AiSessionService', () => {
  let service: AiSessionService;
  let supabase: SupabaseServiceMock;
  let notifications: NotificationsServiceMock;
  const loggerMock = {
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
    trace: jest.fn(),
    fatal: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    supabase = {
      getAdminClient: jest.fn(),
    };
    notifications = {
      sendAdminNotification: jest.fn().mockResolvedValue(null),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AiSessionService,
        { provide: SupabaseService, useValue: supabase },
        { provide: NotificationsService, useValue: notifications },
        { provide: getLoggerToken(AiSessionService.name), useValue: loggerMock },
      ],
    }).compile();

    service = module.get<AiSessionService>(AiSessionService);
  });

  describe('loadOrCreateSession', () => {
    it('should load an existing session', async () => {
      const client = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              maybeSingle: jest
                .fn()
                .mockResolvedValue({ data: { id: 's1', messages: [] }, error: null }),
            }),
          }),
        }),
      };
      supabase.getAdminClient.mockReturnValue(client);

      const session = await service.loadOrCreateSession('s1');
      expect(session.id).toBe('s1');
    });

    it('should create a new session if not found', async () => {
      const client = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
            }),
          }),
          insert: jest.fn().mockResolvedValue({ error: null }),
        }),
      };
      supabase.getAdminClient.mockReturnValue(client);

      const session = await service.loadOrCreateSession('s2');
      expect(session.id).toBe('s2');
      expect(client.from).toHaveBeenCalledWith('chat_sessions');
    });

    it('should log error if load fails', async () => {
      const client = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              maybeSingle: jest
                .fn()
                .mockResolvedValue({ data: null, error: { message: 'Load Error' } }),
            }),
          }),
          insert: jest.fn().mockResolvedValue({ error: null }),
        }),
      };
      supabase.getAdminClient.mockReturnValue(client);

      await service.loadOrCreateSession('s3');
      expect(loggerMock.error).toHaveBeenCalledWith(
        expect.stringContaining('Error loading session'),
      );
    });
  });

  describe('saveSession', () => {
    it('should update session in DB', async () => {
      const client = {
        from: jest.fn().mockReturnValue({
          update: jest.fn().mockReturnValue({
            eq: jest.fn().mockResolvedValue({ error: null }),
          }),
        }),
      };
      supabase.getAdminClient.mockReturnValue(client);

      await service.saveSession({ id: 's1', messages: [] } as ChatSession);
      expect(client.from).toHaveBeenCalledWith('chat_sessions');
    });

    it('should log error if update fails', async () => {
      const client = {
        from: jest.fn().mockReturnValue({
          update: jest.fn().mockReturnValue({
            eq: jest.fn().mockResolvedValue({ error: { message: 'Save Error' } }),
          }),
        }),
      };
      supabase.getAdminClient.mockReturnValue(client);

      await service.saveSession({ id: 's1', messages: [] } as ChatSession);
      expect(loggerMock.error).toHaveBeenCalledWith(
        expect.stringContaining('Error saving session'),
      );
    });
  });

  describe('clearSession', () => {
    it('should delete session from DB', async () => {
      const client = {
        from: jest.fn().mockReturnValue({
          delete: jest.fn().mockReturnValue({
            eq: jest.fn().mockResolvedValue({ error: null }),
          }),
        }),
      };
      supabase.getAdminClient.mockReturnValue(client);

      await service.clearSession('s1');
      expect(client.from).toHaveBeenCalledWith('chat_sessions');
    });
  });

  describe('trimMessages', () => {
    it('should keep only the last 20 messages', () => {
      const messages: ConversationMessage[] = Array(25).fill({
        role: 'user',
        content: 'test',
      }) as ConversationMessage[];
      service.trimMessages(messages);
      expect(messages.length).toBe(20);
    });
  });

  describe('cleanupSessions', () => {
    it('should send summaries and delete expired sessions', async () => {
      const client = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            lt: jest.fn().mockResolvedValue({
              data: [
                {
                  id: 's1',
                  messages: [
                    { role: 'user', content: 'presupuesto' },
                    { role: 'assistant', content: 'ok' },
                    { role: 'user', content: 'pedido' },
                    { role: 'assistant', content: 'done' },
                  ],
                  client_name: 'Test',
                },
              ],
              error: null,
            }),
          }),
          delete: jest.fn().mockReturnValue({
            lt: jest.fn().mockReturnValue({
              select: jest.fn().mockResolvedValue({ data: [{ id: 's1' }], error: null }),
            }),
          }),
        }),
      };
      supabase.getAdminClient.mockReturnValue(client);

      // Trigger via private method
      await (service as unknown as { cleanupSessions: () => Promise<void> }).cleanupSessions();

      expect(notifications.sendAdminNotification).toHaveBeenCalled();
      expect(loggerMock.info).toHaveBeenCalledWith(expect.stringContaining('Cleaned up 1 expired'));
    });

    it('should log error if cleanup fails', async () => {
      const client = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            lt: jest.fn().mockResolvedValue({ data: [], error: null }),
          }),
          delete: jest.fn().mockReturnValue({
            lt: jest.fn().mockReturnValue({
              select: jest
                .fn()
                .mockResolvedValue({ data: null, error: { message: 'Cleanup Error' } }),
            }),
          }),
        }),
      };
      supabase.getAdminClient.mockReturnValue(client);

      await (service as unknown as { cleanupSessions: () => Promise<void> }).cleanupSessions();
      expect(loggerMock.error).toHaveBeenCalledWith(
        expect.stringContaining('Session cleanup error'),
      );
    });
  });

  describe('sendConversationSummary (private)', () => {
    it('should detect topics correctly', async () => {
      const session = {
        id: 's1',
        client_name: 'Adri',
        client_email: 'adri@test.com',
        messages: [
          { role: 'user', content: 'Hola, quiero un presupuesto para mi boda. Cuanto cuesta?' },
          { role: 'assistant', content: 'Hola Adri! Para una boda el precio depende...' },
          { role: 'user', content: 'Quiero comprarlo con bizum y envio rapido' },
          { role: 'assistant', content: 'Perfecto, puedes pagar por bizum.' },
        ],
      };

      await (
        service as unknown as {
          sendConversationSummary: (s: typeof session) => Promise<void>;
        }
      ).sendConversationSummary(session);

      const call = (notifications.sendAdminNotification.mock.calls[0] as string[])[0];
      expect(call).toContain('Presupuesto/Precios');
      expect(call).toContain('Evento especial');
      expect(call).toContain('Interes de compra');
      expect(call).toContain('Pago');
      expect(call).toContain('Envio/Entrega');
      expect(call).toContain('Adri');
    });
  });
});
