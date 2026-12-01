import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { createDatabase, type Database } from '../src/db/client.ts';
import { memberships, orgs, users } from '../src/db/schema.ts';
import { uuidv7 } from '../src/lib/ids.ts';

export interface TestContext {
  app: FastifyInstance;
  database: Database;
  close(): Promise<void>;
}

// Each test file gets its own in-memory PostgreSQL (PGlite) with all migrations applied.
export async function createTestApp(env: Record<string, string> = {}): Promise<TestContext> {
  const database = createDatabase('memory://');
  await database.migrate();
  const config = loadConfig({
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    DATABASE_URL: 'memory://',
    DB_MIGRATE_ON_START: 'false',
    ...env,
  });
  const app = await buildApp(config, { database });
  await app.ready();
  return {
    app,
    database,
    close: async () => {
      await app.close();
      await database.close();
    },
  };
}

export async function seedOrg(
  database: Database,
  members: { email: string; role: 'owner' | 'admin' | 'member' | 'viewer' }[],
) {
  const orgId = uuidv7();
  await database.db.insert(orgs).values({ id: orgId, name: 'Org', slug: `org-${orgId}` });
  const userIds: Record<string, string> = {};
  for (const m of members) {
    const id = uuidv7();
    await database.db.insert(users).values({ id, email: m.email, name: m.email.split('@')[0]! });
    await database.db.insert(memberships).values({ orgId, userId: id, role: m.role });
    userIds[m.email] = id;
  }
  return { orgId, userIds };
}
