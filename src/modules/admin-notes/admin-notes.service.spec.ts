import { Test, TestingModule } from '@nestjs/testing';
import { AdminNotesService } from './admin-notes.service';

describe('AdminNotesService', () => {
  let service: AdminNotesService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AdminNotesService,
        // TODO: mock dependencies
      ],
    }).compile();

    // service = module.get<AdminNotesService>(AdminNotesService);
  });

  it.skip('should be defined', () => {
    // expect(service).toBeDefined();
  });
});
