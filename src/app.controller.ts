import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AppService } from './app.service';
import { SupabaseService } from './common/supabase/supabase.service';

@ApiTags('App')
@Controller()
export class AppController {
  constructor(
    private readonly appService: AppService,
    private readonly supabaseService: SupabaseService,
  ) {}

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  @Get('health')
  @ApiOperation({ summary: 'Health check with service connectivity' })
  async health() {
    let supabaseStatus: 'up' | 'down' = 'down';
    let categoriesAvailable = false;

    try {
      const client = this.supabaseService.getClient();
      const { error } = await client.from('profiles').select('id').limit(1);
      supabaseStatus = error ? 'down' : 'up';

      // Check categories table specifically
      const { error: catError } = await client.from('categories').select('id').limit(1);
      categoriesAvailable = !catError;
    } catch {
      supabaseStatus = 'down';
    }

    return {
      status: (supabaseStatus === 'up' && categoriesAvailable) ? 'ok' : 'degraded',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      services: {
        supabase: supabaseStatus,
        categories_db: categoriesAvailable ? 'up' : 'down',
      },
    };
  }
}
