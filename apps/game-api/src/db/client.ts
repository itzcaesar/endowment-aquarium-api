import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import postgres, { type Sql } from 'postgres';

import * as schema from './schema.js';

export interface DatabaseConnection {
  db: PostgresJsDatabase<typeof schema>;
  sql: Sql;
  close: () => Promise<void>;
}

function needsSsl(databaseUrl: string): boolean {
  const url = new URL(databaseUrl);
  const sslMode = url.searchParams.get('sslmode');
  if (sslMode === 'disable') return false;
  if (sslMode === 'require' || sslMode === 'verify-ca' || sslMode === 'verify-full') return true;
  const hostname = url.hostname;
  return (
    hostname !== 'localhost' &&
    hostname !== '127.0.0.1' &&
    hostname !== '::1' &&
    hostname !== 'postgres'
  );
}

export function createDatabaseConnection(databaseUrl: string): DatabaseConnection {
  const sqlClient = postgres(databaseUrl, {
    max: 10,
    idle_timeout: 20,
    connect_timeout: 10,
    max_lifetime: 1800,
    prepare: false,
    ssl: needsSsl(databaseUrl) ? 'require' : false,
  });

  return {
    db: drizzle(sqlClient, { schema }),
    sql: sqlClient,
    close: async () => {
      await sqlClient.end({ timeout: 5 });
    },
  };
}
