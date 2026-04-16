import { Injectable, ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import { Messages } from '../../../common/constants/messages';

@Injectable()
export class BudgetsTokenService {
  constructor(private readonly configService: ConfigService) {}

  private getBudgetSecret(): string {
    const secret = this.configService.get<string>('BUDGET_TOKEN_SECRET');
    if (!secret || secret === 'placeholder') {
      throw new Error('BUDGET_TOKEN_SECRET must be configured');
    }
    return secret;
  }

  generateBudgetToken(proposalId: string, action: 'accept' | 'reject'): string {
    const secret = this.getBudgetSecret();
    const timestamp = Date.now();
    const payload = `${proposalId}:${action}:${timestamp}`;
    const hmac = crypto.createHmac('sha256', secret).update(payload).digest('hex');
    return `${hmac}:${timestamp}`;
  }

  validateBudgetToken(proposalId: string, action: string, token: string): boolean {
    if (action !== 'accept' && action !== 'reject') return false;
    const secret = this.getBudgetSecret();

    const parts = token.split(':');
    if (parts.length === 2) {
      const [providedHmac, tsStr] = parts;
      const timestamp = parseInt(tsStr, 10);
      if (isNaN(timestamp)) return false;

      const tokenAge = Date.now() - timestamp;
      if (tokenAge > 7 * 24 * 60 * 60 * 1000) {
        throw new ForbiddenException(Messages.Budgets.TOKEN_EXPIRED);
      }

      const payload = `${proposalId}:${action}:${timestamp}`;
      const expected = crypto.createHmac('sha256', secret).update(payload).digest('hex');
      try {
        return crypto.timingSafeEqual(
          Buffer.from(providedHmac, 'hex'),
          Buffer.from(expected, 'hex'),
        );
      } catch {
        return false;
      }
    }

    const GRACE_PERIOD_MS = 30 * 24 * 60 * 60 * 1000;
    const deployTime = new Date('2026-04-02').getTime();
    if (Date.now() - deployTime > GRACE_PERIOD_MS) {
      throw new ForbiddenException(Messages.Budgets.TOKEN_EXPIRED);
    }

    const oldPayload = `${proposalId}:${action}`;
    const oldExpected = crypto.createHmac('sha256', secret).update(oldPayload).digest('hex');
    try {
      return crypto.timingSafeEqual(Buffer.from(token, 'hex'), Buffer.from(oldExpected, 'hex'));
    } catch {
      return false;
    }
  }
}
