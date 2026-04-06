import { Controller, Get, Header } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { PagesService } from './pages.service';
import { HomePageDto } from './dto/home-page.dto';

@ApiTags('Pages')
@Controller('api/v1/page')
export class PagesController {
  constructor(private readonly pageService: PagesService) {}

  @Get('home')
  @Header('Cache-Control', 'public, s-maxage=3600')
  @ApiOperation({
    summary:
      'Obtener datos consolidados para la página de inicio (LCP/CLS Optimization)',
  })
  @ApiResponse({
    status: 200,
    description: 'Datos consolidados para la home',
    type: HomePageDto,
  })
  async getHomePage(): Promise<HomePageDto> {
    return this.pageService.getHomePageData();
  }
}
