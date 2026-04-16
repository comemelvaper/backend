import { Test, TestingModule } from '@nestjs/testing';
import { CustomRequestsService } from './custom-requests.service';

describe('CustomRequestsService', () => {
  let service: CustomRequestsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CustomRequestsService,
        // TODO: mock dependencies
      ],
    }).compile();

    // service = module.get<CustomRequestsService>(CustomRequestsService);
  });

  it.skip('should be defined', () => {
    // expect(service).toBeDefined();
  });
});
