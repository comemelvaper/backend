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

    try {
      const client = this.supabaseService.getClient();
      const { error } = await client.from('profiles').select('id').limit(1);
      supabaseStatus = error ? 'down' : 'up';
    } catch {
      supabaseStatus = 'down';
    }

    return {
      status: supabaseStatus === 'up' ? 'ok' : 'degraded',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      services: {
        supabase: supabaseStatus,
      },
    };
  }
}
