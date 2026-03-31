import { Test, TestingModule } from '@nestjs/testing';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

describe('AuthController', () => {
  let controller: AuthController;
  let module: TestingModule;

  const mockAuthService = {
    signIn: jest.fn(),
    signUp: jest.fn(),
    forgotPassword: jest.fn(),
    resetPassword: jest.fn(),
    changePassword: jest.fn(),
    resendVerification: jest.fn(),
    refreshSession: jest.fn(),
    validateSession: jest.fn(),
    setSessionCookie: jest.fn(),
    clearSessionCookie: jest.fn(),
    generate2FASecret: jest.fn(),
    enable2FA: jest.fn(),
    verify2FA: jest.fn(),
    disable2FA: jest.fn(),
  };

  beforeEach(async () => {
    module = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        {
          provide: AuthService,
          useValue: mockAuthService,
        },
      ],
    }).compile();

    controller = module.get<AuthController>(AuthController);
  });

  afterEach(async () => {
    await module.close();
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
