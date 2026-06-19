import { Test, TestingModule } from '@nestjs/testing';
import { ConversationsService } from './conversations.service';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  InternalServerErrorException,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';

describe('ConversationsService', () => {
  let service: ConversationsService;
  let mockSupabase: any;

  function createMockChain() {
    const chain: any = {
      select: jest.fn().mockReturnThis(),
      insert: jest.fn().mockReturnThis(),
      update: jest.fn().mockReturnThis(),
      delete: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      order: jest.fn().mockReturnThis(),
      range: jest.fn().mockReturnThis(),
      single: jest.fn().mockReturnThis(),
      then: jest
        .fn()
        .mockImplementation((fn) => Promise.resolve({ data: [], error: null }).then(fn)),
    };
    return chain;
  }

  beforeEach(async () => {
    mockSupabase = {
      from: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      insert: jest.fn().mockReturnThis(),
      update: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      order: jest.fn().mockReturnThis(),
      range: jest.fn().mockReturnThis(),
      single: jest.fn().mockReturnThis(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ConversationsService,
        {
          provide: SupabaseService,
          useValue: {
            getAdminClient: jest.fn().mockReturnValue(mockSupabase),
          },
        },
        {
          provide: NotificationsService,
          useValue: {
            sendAdminNotification: jest.fn().mockResolvedValue(undefined),
            sendConversationReply: jest.fn().mockResolvedValue(undefined),
          },
        },
      ],
    }).compile();

    service = module.get<ConversationsService>(ConversationsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('findConversations()', () => {
    it('should return paginated results for admin', async () => {
      mockSupabase.from.mockReturnValueOnce({
        select: jest.fn().mockResolvedValue({ count: 1, error: null }),
      });
      mockSupabase.from.mockReturnValueOnce({
        select: jest.fn().mockReturnThis(),
        order: jest.fn().mockReturnThis(),
        range: jest.fn().mockResolvedValue({ data: [{ id: 'c1' }], error: null }),
      });

      const res = await service.findConversations('u1', 'admin', { page: 1, limit: 10 });
      expect(res.data.length).toBe(1);
    });

    it('should filter by userId for user', async () => {
      const chain = createMockChain();
      mockSupabase.from.mockReturnValue(chain);
      await service.findConversations('u1', 'user', { page: 1, limit: 10 });
      expect(chain.eq).toHaveBeenCalledWith('user_id', 'u1');
    });

    it('should throw on error', async () => {
      mockSupabase.from.mockReturnValueOnce({ select: jest.fn().mockResolvedValue({ count: 0 }) });
      mockSupabase.from.mockReturnValueOnce({
        select: jest.fn().mockReturnThis(),
        order: jest.fn().mockReturnThis(),
        range: jest.fn().mockResolvedValue({ error: { message: 'Fail' } }),
      });
      await expect(service.findConversations('u1', 'admin', {})).rejects.toThrow(
        InternalServerErrorException,
      );
    });
  });

  describe('getMessages()', () => {
    it('should return messages if authorized', async () => {
      mockSupabase.from.mockReturnValueOnce({
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        single: jest.fn().mockResolvedValue({ data: { id: 'c1', user_id: 'u1' }, error: null }),
      });
      mockSupabase.from.mockReturnValueOnce({
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockResolvedValue({ count: 1 }),
      });
      mockSupabase.from.mockReturnValueOnce({
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        order: jest.fn().mockReturnThis(),
        range: jest.fn().mockResolvedValue({ data: [{ id: 'm1' }], error: null }),
      });

      const res = await service.getMessages('c1', 'u1', 'user', { page: 1, limit: 50 });
      expect(res.data.length).toBe(1);
    });

    it('should throw Forbidden if not authorized', async () => {
      mockSupabase.from.mockReturnValueOnce({
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        single: jest.fn().mockResolvedValue({ data: { id: 'c1', user_id: 'other' }, error: null }),
      });
      await expect(service.getMessages('c1', 'u1', 'user', {})).rejects.toThrow(ForbiddenException);
    });

    it('should throw on error', async () => {
      mockSupabase.from.mockReturnValueOnce({
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        single: jest.fn().mockResolvedValue({ data: { id: 'c1', user_id: 'u1' }, error: null }),
      });
      mockSupabase.from.mockReturnValueOnce({
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockResolvedValue({ count: 1 }),
      });
      mockSupabase.from.mockReturnValueOnce({
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        order: jest.fn().mockReturnThis(),
        range: jest.fn().mockResolvedValue({ error: { message: 'Fail' } }),
      });
      await expect(service.getMessages('c1', 'u1', 'user', {})).rejects.toThrow(
        InternalServerErrorException,
      );
    });
  });

  describe('create()', () => {
    it('should create conversation and initial message', async () => {
      mockSupabase.from.mockReturnValueOnce({
        insert: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        single: jest.fn().mockResolvedValue({ data: { id: 'c1' }, error: null }),
      });
      mockSupabase.from.mockReturnValueOnce({
        insert: jest.fn().mockResolvedValue({ error: null }),
      });

      const res = await service.create('u1', 'Sub', 'Msg');
      expect(res.id).toBe('c1');
    });

    it('should handle email error and throw on conv error', async () => {
      (service as any).notificationsService.sendAdminNotification.mockRejectedValueOnce(
        new Error('Email fail'),
      );
      mockSupabase.from.mockReturnValueOnce({
        insert: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        single: jest.fn().mockResolvedValue({ error: { message: 'Fail' } }),
      });
      await expect(service.create('u1', 'S', 'M')).rejects.toThrow(InternalServerErrorException);
    });
  });

  describe('sendMessage()', () => {
    it('should notify client if admin sends message', async () => {
      const chain1 = {
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        single: jest.fn().mockResolvedValue({ data: { user_id: 'u1' } }),
      };
      const chain2 = {
        insert: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        single: jest.fn().mockResolvedValue({ data: {} }),
      };
      const chain3 = { update: jest.fn().mockReturnThis(), eq: jest.fn().mockResolvedValue({}) };
      const chain4 = {
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        single: jest.fn().mockResolvedValue({ data: { email: 'test@test.com' } }),
      };
      mockSupabase.from
        .mockReturnValueOnce(chain1)
        .mockReturnValueOnce(chain2)
        .mockReturnValueOnce(chain3)
        .mockReturnValueOnce(chain4);

      await service.sendMessage('c1', 'a1', 'admin', 'Test');
      expect((service as any).notificationsService.sendConversationReply).toHaveBeenCalled();
    });

    it('should notify admin if client sends message', async () => {
      const chain1 = {
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        single: jest.fn().mockResolvedValue({ data: { user_id: 'u1' } }),
      };
      const chain2 = {
        insert: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        single: jest.fn().mockResolvedValue({ data: {} }),
      };
      const chain3 = { update: jest.fn().mockReturnThis(), eq: jest.fn().mockResolvedValue({}) };
      mockSupabase.from
        .mockReturnValueOnce(chain1)
        .mockReturnValueOnce(chain2)
        .mockReturnValueOnce(chain3);

      await service.sendMessage('c1', 'u1', 'user', 'Help');
      expect((service as any).notificationsService.sendAdminNotification).toHaveBeenCalled();
    });

    it('should handle email error and throw on insert error', async () => {
      (service as any).notificationsService.sendConversationReply.mockRejectedValueOnce(
        new Error('Email fail'),
      );
      mockSupabase.from.mockReturnValueOnce({
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        single: jest.fn().mockResolvedValue({ data: { id: 'c1', user_id: 'u1' }, error: null }),
      });
      mockSupabase.from.mockReturnValueOnce({
        insert: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        single: jest.fn().mockResolvedValue({ error: { message: 'Fail' } }),
      });
      await expect(service.sendMessage('c1', 'u1', 'user', 'H')).rejects.toThrow(
        InternalServerErrorException,
      );
    });
  });

  describe('getAdminUnreadCount()', () => {
    it('should return count', async () => {
      mockSupabase.from.mockReturnValueOnce({
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        then: jest.fn().mockImplementation((fn) => fn({ count: 5, error: null })),
      });
      const res = await service.getAdminUnreadCount();
      expect(res).toBe(5);
    });

    it('should throw on error', async () => {
      mockSupabase.from.mockReturnValueOnce({
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        then: jest.fn().mockImplementation((fn) => fn({ error: { message: 'Fail' } })),
      });
      await expect(service.getAdminUnreadCount()).rejects.toThrow(InternalServerErrorException);
    });
  });

  describe('markAsRead()', () => {
    it('should mark other party messages as read', async () => {
      mockSupabase.from.mockReturnValueOnce({
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        single: jest.fn().mockResolvedValue({ data: { id: 'c1', user_id: 'u1' }, error: null }),
      });
      mockSupabase.from.mockReturnValueOnce({
        update: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        select: jest.fn().mockResolvedValue({ data: [{ id: 'm1' }], error: null }),
      });

      const res = await service.markAsRead('c1', 'a1', 'admin');
      expect(res.updated).toBe(1);
    });

    it('should throw Forbidden if not owner', async () => {
      mockSupabase.from.mockReturnValueOnce({
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        single: jest.fn().mockResolvedValue({ data: { user_id: 'other' } }),
      });
      await expect(service.markAsRead('c1', 'u1', 'user')).rejects.toThrow(ForbiddenException);
    });

    it('should throw on update error', async () => {
      mockSupabase.from.mockReturnValueOnce({
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        single: jest.fn().mockResolvedValue({ data: { id: 'c1', user_id: 'u1' }, error: null }),
      });
      mockSupabase.from.mockReturnValueOnce({
        update: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        select: jest.fn().mockResolvedValue({ error: { message: 'Fail' } }),
      });
      await expect(service.markAsRead('c1', 'a1', 'admin')).rejects.toThrow(
        InternalServerErrorException,
      );
    });
  });
});
