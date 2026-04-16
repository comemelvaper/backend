import { Test, TestingModule } from '@nestjs/testing';
import { BlogService } from './blog.service';

describe('BlogService', () => {
  let service: BlogService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BlogService,
        // TODO: mock dependencies
      ],
    }).compile();

    // service = module.get<BlogService>(BlogService);
  });

  it.skip('should be defined', () => {
    // expect(service).toBeDefined();
  });
});
