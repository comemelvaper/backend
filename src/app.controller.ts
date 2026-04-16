import { Controller, Get, Header } from '@nestjs/common';
import { ApiOperation, ApiTags, ApiExcludeEndpoint } from '@nestjs/swagger';
import { AppService, type BasicHealthPayload } from './app.service';
import { SupabaseService } from './common/supabase/supabase.service';

@ApiTags('App')
@Controller()
export class AppController {
  constructor(
    private readonly appService: AppService,
    private readonly supabaseService: SupabaseService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Root endpoint — returns basic service health' })
  getRoot(): BasicHealthPayload {
    return this.appService.getBasicHealth();
  }

  @Get('robots.txt')
  @ApiExcludeEndpoint()
  @Header('Content-Type', 'text/plain')
  robots(): string {
    return 'User-agent: *\nDisallow: /\n';
  }

  @Get('health')
  @ApiOperation({ summary: 'Health check with service connectivity' })
  async health(): Promise<{
    status: string;
    timestamp: string;
    uptime: number;
    services: {
      supabase: 'up' | 'down';
      categories_db: 'up' | 'down';
    };
  }> {
    let supabaseStatus: 'up' | 'down' = 'down';
    let categoriesAvailable = false;

    try {
      const client = this.supabaseService.getAdminClient();
      const { error: profileError } = await client
        .from('profiles')
        .select('id', { count: 'estimated', head: true })
        .limit(1);
      supabaseStatus = profileError ? 'down' : 'up';

      // Check categories table specifically
      const { error: catError } = await client
        .from('categories')
        .select('id', { count: 'estimated', head: true })
        .limit(1);
      categoriesAvailable = !catError;
    } catch {
      supabaseStatus = 'down';
    }

    const overallStatus = supabaseStatus === 'up' && categoriesAvailable ? 'ok' : 'degraded';

    return {
      status: overallStatus,
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      services: {
        supabase: supabaseStatus,
        categories_db: categoriesAvailable ? 'up' : 'down',
      },
    };
  }
}
