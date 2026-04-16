import { Test, TestingModule } from '@nestjs/testing';
import { UploadService } from './upload.service';

describe('UploadService', () => {
  let service: UploadService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UploadService,
        // TODO: mock dependencies
      ],
    }).compile();

    // service = module.get<UploadService>(UploadService);
  });

  it.skip('should be defined', () => {
    // expect(service).toBeDefined();
  });
});
