import { Test, TestingModule } from '@nestjs/testing';
import { AuditService } from './audit.service';

describe('AuditService', () => {
  let service: AuditService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuditService,
        // TODO: mock dependencies
      ],
    }).compile();

    // service = module.get<AuditService>(AuditService);
  });

  it.skip('should be defined', () => {
    // expect(service).toBeDefined();
  });
});
