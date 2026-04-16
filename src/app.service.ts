import { Injectable } from '@nestjs/common';

export interface BasicHealthPayload {
  status: 'ok';
  service: string;
  timestamp: string;
  uptime: number;
}

@Injectable()
export class AppService {
  getBasicHealth(): BasicHealthPayload {
    return {
      status: 'ok',
      service: 'marta-web-back',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
    };
  }
}
