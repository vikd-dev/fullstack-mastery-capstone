import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance, InjectOptions } from 'fastify';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { createDatabase, type Database, memberships } from '@taskflow/db';

export const ORIGIN = 'http://localhost:5700';
export const PASSWORD = 'correct horse battery staple';

export interface TestContext {
  app: FastifyInstance;
  database: Database;
  filesDir: string;
  close(): Promise<void>;
}

// Each test file gets its own in-memory PostgreSQL (PGlite) with all migrations applied.
// Redis is the shared test instance from global-setup.ts.
export async function createTestApp(
  env: Record<string, string> = {},
  shared: { database?: Database } = {},
): Promise<TestContext> {
  const database = shared.database ?? createDatabase('memory://');
  if (!shared.database) await database.migrate();
  const filesDir = await mkdtemp(join(tmpdir(), 'taskflow-files-'));
  const config = loadConfig({
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    DATABASE_URL: 'memory://',
    DB_MIGRATE_ON_START: 'false',
    REDIS_URL: 'redis://127.0.0.1:6394',
    CORS_ORIGINS: ORIGIN,
    FILES_DIR: filesDir,
    ...env,
  });
  const app = await buildApp(config, { database });
  await app.ready();
  return {
    app,
    database,
    filesDir,
    close: async () => {
      await app.close();
      if (!shared.database) await database.close();
    },
  };
}

export function cookieFrom(res: { headers: Record<string, unknown> }): string {
  const raw = res.headers['set-cookie'];
  const list = Array.isArray(raw) ? raw : [raw];
  const c = list.find((v): v is string => typeof v === 'string' && v.startsWith('tf_session='));
  if (!c) throw new Error('no session cookie');
  return c.split(';')[0]!;
}

export interface TestUser {
  userId: string;
  orgId: string; // the org created at signup; the user is its owner
  cookie: string;
}

export async function signup(ctx: TestContext, email: string): Promise<TestUser> {
  const res = await ctx.app.inject({
    method: 'POST',
    url: '/auth/signup',
    headers: { origin: ORIGIN },
    payload: { email, password: PASSWORD, name: email.split('@')[0], orgName: `${email} org` },
  });
  if (res.statusCode !== 201) throw new Error(`signup failed: ${res.body}`);
  const body = res.json<{ user: { id: string }; memberships: { orgId: string }[] }>();
  return { userId: body.user.id, orgId: body.memberships[0]!.orgId, cookie: cookieFrom(res) };
}

export async function addMember(
  ctx: TestContext,
  orgId: string,
  userId: string,
  role: 'owner' | 'admin' | 'member' | 'viewer',
): Promise<void> {
  await ctx.database.db.insert(memberships).values({ orgId, userId, role });
}

// A tiny client: sends the session cookie and a trusted Origin, like the browser does.
export function as(ctx: TestContext, user: { cookie: string }) {
  return (opts: InjectOptions) =>
    ctx.app.inject({
      ...opts,
      headers: { origin: ORIGIN, cookie: user.cookie, ...opts.headers },
    });
}
