import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import postgres, { type Sql } from 'postgres';

import * as schema from './schema.js';

export interface DatabaseConnection {
  db: PostgresJsDatabase<typeof schema>;
  sql: Sql;
  close: () => Promise<void>;
}

export function resolveSslConfig(databaseUrl: string): false | { rejectUnauthorized: boolean } {
  const url = new URL(databaseUrl);
  const sslMode = url.searchParams.get('sslmode');
  if (sslMode === 'disable') return false;
  if (sslMode === 'verify-ca' || sslMode === 'verify-full') {
    return { rejectUnauthorized: true };
  }
  if (sslMode === 'require') {
    return { rejectUnauthorized: process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== 'false' };
  }
  const hostname = url.hostname;
  const isLocal =
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '::1' ||
    hostname === 'postgres';
  return isLocal ? false : { rejectUnauthorized: true };
}

export function resolvePrepareFlag(databaseUrl: string, override?: boolean): boolean {
  if (override !== undefined) return override;
  const url = new URL(databaseUrl);
  // Port 6543 is the standard PgBouncer/Supabase transaction pooler port where prepared statements are unsupported.
  return url.port !== '6543';
}

export function createDatabaseConnection(
  databaseUrl: string,
  options?: { prepare?: boolean },
): DatabaseConnection {
  const sqlClient = postgres(databaseUrl, {
    max: 10,
    idle_timeout: 20,
    connect_timeout: 10,
    max_lifetime: 1800,
    prepare: resolvePrepareFlag(databaseUrl, options?.prepare),
    ssl: resolveSslConfig(databaseUrl),
  });

  return {
    db: drizzle(sqlClient, { schema }),
    sql: sqlClient,
    close: async () => {
      await sqlClient.end({ timeout: 5 });
    },
  };
}
