import { Module } from '@nestjs/common';
import { OutreachController } from './outreach.controller';
import { OutreachService } from './outreach.service';
import { OutreachCompaniesService } from './outreach-companies.service';
import { OutreachCampaignService } from './outreach-campaign.service';
import { SupabaseModule } from '../../common/supabase/supabase.module';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [SupabaseModule, AuthModule],
  controllers: [OutreachController],
  providers: [
    OutreachService,
    OutreachCompaniesService,
    OutreachCampaignService,
  ],
})
export class OutreachModule {}
