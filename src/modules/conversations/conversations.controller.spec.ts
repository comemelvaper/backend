import { Test, TestingModule } from '@nestjs/testing';
import { ConversationsController } from './conversations.controller';
import { ConversationsService } from './conversations.service';
import { CreateConversationDto } from './dto/create-conversation.dto';
import { SendMessageDto } from './dto/send-message.dto';
import { SupabaseAuthGuard } from '../auth/guards/auth.guard';

describe('ConversationsController', () => {
  let controller: ConversationsController;
  let service: ConversationsService;

  const mockConversationsService = {
    findConversations: jest.fn(),
    getMessages: jest.fn(),
    create: jest.fn(),
    sendMessage: jest.fn(),
    getAdminUnreadCount: jest.fn(),
    markAsRead: jest.fn(),
  };

  const mockSupabaseAuthGuard = {
    canActivate: jest.fn().mockReturnValue(true),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ConversationsController],
      providers: [
        {
          provide: ConversationsService,
          useValue: mockConversationsService,
        },
      ],
    })
      .overrideGuard(SupabaseAuthGuard)
      .useValue(mockSupabaseAuthGuard)
      .compile();

    controller = module.get<ConversationsController>(ConversationsController);
    service = module.get<ConversationsService>(ConversationsService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('findAll', () => {
    it('should call service.findConversations', async () => {
      const userId = 'user-1';
      const role = 'client';
      const pagination = { page: 1, limit: 20 };
      const req = { user: { id: userId, profile: { role } } };

      mockConversationsService.findConversations.mockResolvedValue({
        data: [],
        meta: { total: 0, page: 1, limit: 20, totalPages: 0 },
      });

      await controller.findAll(pagination, req as any);
      expect(service.findConversations).toHaveBeenCalledWith(userId, role, pagination);
    });
  });

  describe('getMessages', () => {
    it('should call service.getMessages', async () => {
      const id = 'conv-1';
      const userId = 'user-1';
      const role = 'client';
      const pagination = { page: 1, limit: 50 };
      const req = { user: { id: userId, profile: { role } } };

      mockConversationsService.getMessages.mockResolvedValue({
        data: [],
        meta: { total: 0, page: 1, limit: 50, totalPages: 0 },
      });

      await controller.getMessages(id, pagination, req as any);
      expect(service.getMessages).toHaveBeenCalledWith(id, userId, role, pagination);
    });
  });

  describe('create', () => {
    it('should call service.create', async () => {
      const userId = 'user-1';
      const dto: CreateConversationDto = { subject: 'Test', message: 'Hello' };
      const req = { user: { id: userId } };

      mockConversationsService.create.mockResolvedValue({ id: 'conv-1' });

      await controller.create(dto, req as any);
      expect(service.create).toHaveBeenCalledWith(userId, dto.subject, dto.message);
    });
  });

  describe('sendMessage', () => {
    it('should call service.sendMessage', async () => {
      const id = 'conv-1';
      const userId = 'user-1';
      const role = 'client';
      const dto: SendMessageDto = { content: 'Reply' };
      const req = { user: { id: userId, profile: { role } } };

      mockConversationsService.sendMessage.mockResolvedValue({ id: 'msg-1' });

      await controller.sendMessage(id, dto, req as any);
      expect(service.sendMessage).toHaveBeenCalledWith(id, userId, 'user', dto.content);
    });
  });

  describe('markAsRead', () => {
    it('should call service.markAsRead', async () => {
      const id = 'conv-1';
      const userId = 'user-1';
      const role = 'client';
      const req = { user: { id: userId, profile: { role } } };

      mockConversationsService.markAsRead.mockResolvedValue({ updated: 2 });

      await controller.markAsRead(id, req as any);
      expect(service.markAsRead).toHaveBeenCalledWith(id, userId, role);
    });
  });
});
