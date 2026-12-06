import path from 'node:path';
import { fileURLToPath } from 'node:url';

import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({
  path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../.env'),
});
dotenv.config();

const environmentSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    GAME_API_PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
    DATABASE_URL: z.url().startsWith('postgresql://'),
    ENDOWMENT_WEBHOOK_SECRET: z.string().min(16),
    ENDOWMENT_API_BASE_URL: z.url().startsWith('http'),
    ENDOWMENT_API_TICKET: z.string().min(1),
    ENDOWMENT_API_TIMEOUT_MS: z.coerce.number().int().positive().default(5_000),
    ADMIN_DASHBOARD_TOKEN: z.string().min(32).optional(),
    WEBHOOK_TIMESTAMP_TOLERANCE_SECONDS: z.coerce.number().int().positive().default(300),
    CORS_ORIGINS: z.string().default('http://localhost:5173,http://localhost:8080'),
    TRUST_PROXY: z.string().optional(),
    ENABLE_API_DOCS: z.enum(['true', 'false']).optional(),
    AUTH_NIK_ASSERTION_SECRET: z.string().min(32).optional(),
    DATABASE_PREPARED_STATEMENTS: z.enum(['true', 'false']).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === 'production') {
      if (data.ENDOWMENT_WEBHOOK_SECRET.length < 32) {
        ctx.addIssue({
          code: 'custom',
          path: ['ENDOWMENT_WEBHOOK_SECRET'],
          message: 'ENDOWMENT_WEBHOOK_SECRET must be at least 32 characters in production',
        });
      }
      if (data.ENDOWMENT_API_TICKET.length < 16) {
        ctx.addIssue({
          code: 'custom',
          path: ['ENDOWMENT_API_TICKET'],
          message: 'ENDOWMENT_API_TICKET must be at least 16 characters in production',
        });
      }
    }
  });

export interface GameApiConfig {
  nodeEnv: 'development' | 'test' | 'production';
  logLevel: 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace' | 'silent';
  port: number;
  databaseUrl: string;
  webhookSecret: string;
  endowmentApiBaseUrl: string;
  endowmentApiTicket: string;
  endowmentApiTimeoutMs: number;
  /** Enables /api/v1/admin/stats for the ops dashboard when set. */
  adminDashboardToken?: string;
  webhookTimestampToleranceSeconds: number;
  corsOrigins: string[];
  trustProxy?: string[];
  enableApiDocs?: boolean;
  authNikAssertionSecret?: string;
  databasePreparedStatements?: boolean;
}

export function readGameApiConfig(environment: NodeJS.ProcessEnv = process.env): GameApiConfig {
  const result = environmentSchema.safeParse(environment);
  if (!result.success) {
    throw new Error(`Invalid Game API configuration: ${z.prettifyError(result.error)}`);
  }

  const parsedTrustProxy = result.data.TRUST_PROXY
    ? result.data.TRUST_PROXY.split(',')
        .map((entry) => entry.trim())
        .filter(Boolean)
    : ['127.0.0.1', '::1'];

  return {
    nodeEnv: result.data.NODE_ENV,
    logLevel: result.data.LOG_LEVEL,
    port: result.data.GAME_API_PORT,
    databaseUrl: result.data.DATABASE_URL,
    webhookSecret: result.data.ENDOWMENT_WEBHOOK_SECRET,
    endowmentApiBaseUrl: result.data.ENDOWMENT_API_BASE_URL,
    endowmentApiTicket: result.data.ENDOWMENT_API_TICKET,
    endowmentApiTimeoutMs: result.data.ENDOWMENT_API_TIMEOUT_MS,
    adminDashboardToken: result.data.ADMIN_DASHBOARD_TOKEN,
    webhookTimestampToleranceSeconds: result.data.WEBHOOK_TIMESTAMP_TOLERANCE_SECONDS,
    corsOrigins: result.data.CORS_ORIGINS.split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
    trustProxy: parsedTrustProxy.length > 0 ? parsedTrustProxy : ['127.0.0.1', '::1'],
    enableApiDocs:
      result.data.ENABLE_API_DOCS !== undefined
        ? result.data.ENABLE_API_DOCS === 'true'
        : result.data.NODE_ENV !== 'production',
    authNikAssertionSecret: result.data.AUTH_NIK_ASSERTION_SECRET,
    databasePreparedStatements:
      result.data.DATABASE_PREPARED_STATEMENTS !== undefined
        ? result.data.DATABASE_PREPARED_STATEMENTS === 'true'
        : undefined,
  };
}
