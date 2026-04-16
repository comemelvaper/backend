import { Test, TestingModule } from '@nestjs/testing';
import { ImagesService } from './images.service';

describe('ImagesService', () => {
  let service: ImagesService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ImagesService,
        // TODO: mock dependencies
      ],
    }).compile();

    // service = module.get<ImagesService>(ImagesService);
  });

  it.skip('should be defined', () => {
    // expect(service).toBeDefined();
  });
});
