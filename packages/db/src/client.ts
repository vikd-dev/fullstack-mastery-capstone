import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { migrate as migratePglite } from 'drizzle-orm/pglite/migrator';
import { drizzle as drizzlePg } from 'drizzle-orm/node-postgres';
import { migrate as migratePg } from 'drizzle-orm/node-postgres/migrator';
import { sql } from 'drizzle-orm';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { Pool } from 'pg';
import * as schema from './schema.ts';

// One type for both drivers. Services and repositories only see this type,
// so the same code runs on PGlite (dev, tests) and on a real PostgreSQL server.
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
export type DbOrTx = Db | Tx;

export interface Database {
  db: Db;
  migrate(): Promise<void>;
  close(): Promise<void>;
}

// At startup the database may still be booting (docker compose, the dev PGlite server).
// Retry "select 1" for a while instead of crashing on the first ECONNREFUSED.
export async function waitForDatabase(
  database: Database,
  opts: { attempts?: number; delayMs?: number } = {},
): Promise<void> {
  const attempts = opts.attempts ?? 30;
  for (let i = 1; ; i++) {
    try {
      await database.db.execute(sql`select 1`);
      return;
    } catch (err) {
      if (i >= attempts) throw err;
      await new Promise((r) => setTimeout(r, opts.delayMs ?? 500));
    }
  }
}

const migrationsFolder = fileURLToPath(new URL('../drizzle', import.meta.url));

// DATABASE_URL forms:
//   memory://                 in-process PGlite, data in RAM (tests)
//   pglite://./.data/pglite   in-process PGlite, data in a folder
//   postgres://user:pass@host:port/db   any PostgreSQL server (or the PGlite socket server)
export function createDatabase(url: string, opts: { poolMax?: number } = {}): Database {
  if (url.startsWith('memory://') || url.startsWith('pglite://')) {
    const dataDir = url.startsWith('pglite://') ? url.slice('pglite://'.length) : undefined;
    if (dataDir) mkdirSync(dataDir, { recursive: true });
    const client = new PGlite(dataDir);
    const db = drizzlePglite({ client, schema });
    return {
      db,
      migrate: () => migratePglite(db, { migrationsFolder }),
      close: () => client.close(),
    };
  }
  const pool = new Pool({ connectionString: url, max: opts.poolMax ?? 10 });
  const db = drizzlePg({ client: pool, schema });
  return {
    db,
    migrate: () => migratePg(db, { migrationsFolder }),
    close: () => pool.end(),
  };
}
