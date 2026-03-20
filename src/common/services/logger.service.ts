import {
  Injectable,
  LoggerService as NestLoggerService,
  LogLevel,
  Scope,
} from '@nestjs/common';
import { CORRELATION_ID_HEADER } from '../middleware/correlation-id.middleware';
import type { Request } from 'express';

interface StructuredLog {
  timestamp: string;
  level: string;
  context?: string;
  correlationId?: string;
  message: string;
  [key: string]: unknown;
}

/**
 * Structured Logger Service
 *
 * - Adds correlationId to all log entries (from request or manually set)
 * - JSON output in production, human-readable in development
 */
@Injectable({ scope: Scope.TRANSIENT })
export class StructuredLoggerService implements NestLoggerService {
  private context?: string;
  private correlationId?: string;
  private readonly isProduction = process.env.NODE_ENV === 'production';

  setContext(context: string): void {
    this.context = context;
  }

  setCorrelationId(correlationId: string): void {
    this.correlationId = correlationId;
  }

  extractCorrelationId(request: Request): string | undefined {
    const id = request.headers[CORRELATION_ID_HEADER];
    if (typeof id === 'string') {
      this.correlationId = id;
      return id;
    }
    return undefined;
  }

  log(message: string, ...optionalParams: unknown[]): void {
    this.writeLog('log', message, optionalParams);
  }

  error(message: string, ...optionalParams: unknown[]): void {
    this.writeLog('error', message, optionalParams);
  }

  warn(message: string, ...optionalParams: unknown[]): void {
    this.writeLog('warn', message, optionalParams);
  }

  debug(message: string, ...optionalParams: unknown[]): void {
    this.writeLog('debug', message, optionalParams);
  }

  verbose(message: string, ...optionalParams: unknown[]): void {
    this.writeLog('verbose', message, optionalParams);
  }

  fatal(message: string, ...optionalParams: unknown[]): void {
    this.writeLog('fatal', message, optionalParams);
  }

  setLogLevels(_levels: LogLevel[]): void {
    // Delegated to NestJS default log level configuration
  }

  private writeLog(
    level: string,
    message: string,
    optionalParams: unknown[],
  ): void {
    const context =
      typeof optionalParams[optionalParams.length - 1] === 'string'
        ? (optionalParams.pop() as string)
        : this.context;

    const entry: StructuredLog = {
      timestamp: new Date().toISOString(),
      level,
      context,
      correlationId: this.correlationId,
      message,
    };

    if (optionalParams.length > 0) {
      entry.meta =
        optionalParams.length === 1 ? optionalParams[0] : optionalParams;
    }

    if (this.isProduction) {
      this.writeJson(level, entry);
    } else {
      this.writeHuman(level, entry);
    }
  }

  private writeJson(level: string, entry: StructuredLog): void {
    const output = JSON.stringify(entry);
    if (level === 'error' || level === 'fatal') {
      process.stderr.write(output + '\n');
    } else {
      process.stdout.write(output + '\n');
    }
  }

  private writeHuman(level: string, entry: StructuredLog): void {
    const tag = level.toUpperCase().padEnd(7);
    const ctx = entry.context ? `[${entry.context}]` : '';
    const cid = entry.correlationId
      ? ` (cid:${entry.correlationId.slice(0, 8)})`
      : '';
    const meta = entry.meta ? ` ${JSON.stringify(entry.meta)}` : '';
    const line = `${entry.timestamp} ${tag} ${ctx}${cid} ${entry.message}${meta}`;

    if (level === 'error' || level === 'fatal') {
      process.stderr.write(line + '\n');
    } else {
      process.stdout.write(line + '\n');
    }
  }
}
