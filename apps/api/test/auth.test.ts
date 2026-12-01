import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { sessions, users } from '../src/db/schema.ts';
import { hashToken } from '../src/modules/auth/sessions.ts';
import {
  ORIGIN,
  PASSWORD,
  as,
  cookieFrom,
  createTestApp,
  signup,
  type TestContext,
} from './helpers.ts';

let ctx: TestContext;
beforeAll(async () => {
  ctx = await createTestApp();
});
afterAll(() => ctx.close());

const login = (email: string, password: string) =>
  ctx.app.inject({
    method: 'POST',
    url: '/auth/login',
    headers: { origin: ORIGIN },
    payload: { email, password },
  });

describe('signup and login', () => {
  it('signup sets an HttpOnly SameSite=Lax session cookie and creates an owned org', async () => {
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/auth/signup',
      headers: { origin: ORIGIN },
      payload: { email: 'Sam@Example.com', password: PASSWORD, name: 'Sam', orgName: 'Sam Co' },
    });
    expect(res.statusCode).toBe(201);
    const setCookie = String(res.headers['set-cookie']);
    expect(setCookie).toMatch(/tf_session=/);
    expect(setCookie).toMatch(/HttpOnly/);
    expect(setCookie).toMatch(/SameSite=Lax/);
    const body = res.json();
    expect(body.user.email).toBe('sam@example.com');
    expect(body.memberships[0]).toMatchObject({ orgName: 'Sam Co', role: 'owner' });
  });

  it('stores an argon2id hash, never the password', async () => {
    const [u] = await ctx.database.db
      .select()
      .from(users)
      .where(eq(users.email, 'sam@example.com'));
    expect(u!.passwordHash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
  });

  it('stores only the SHA-256 of the session token', async () => {
    const u = await signup(ctx, 'hash@example.com');
    const token = u.cookie.split('=')[1]!;
    const rows = await ctx.database.db.select().from(sessions);
    expect(rows.some((r) => r.id === token)).toBe(false);
    expect(rows.some((r) => r.id === hashToken(token))).toBe(true);
  });

  it('rejects a duplicate email (409)', async () => {
    await signup(ctx, 'dup@example.com');
    await expect(signup(ctx, 'DUP@example.com')).rejects.toThrow(/409|already/);
  });

  it('rejects a short password (400)', async () => {
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/auth/signup',
      headers: { origin: ORIGIN },
      payload: { email: 'short@example.com', password: 'short', name: 'S', orgName: 'S' },
    });
    expect(res.statusCode).toBe(400);
  });

  it('login works and returns the same message for unknown email and wrong password', async () => {
    await signup(ctx, 'lee@example.com');
    expect((await login('lee@example.com', PASSWORD)).statusCode).toBe(200);
    const wrong = await login('lee@example.com', 'not the password');
    const unknown = await login('nobody@example.com', 'not the password');
    expect(wrong.statusCode).toBe(401);
    expect(unknown.statusCode).toBe(401);
    expect(wrong.json().detail).toBe(unknown.json().detail);
  });

  it('GET /auth/me needs a session', async () => {
    expect((await ctx.app.inject({ url: '/auth/me' })).statusCode).toBe(401);
    const u = await signup(ctx, 'me@example.com');
    const res = await as(ctx, u)({ url: '/auth/me' });
    expect(res.statusCode).toBe(200);
    expect(res.json().user.email).toBe('me@example.com');
  });

  it('logout deletes the server-side session', async () => {
    const u = await signup(ctx, 'out@example.com');
    const api = as(ctx, u);
    expect((await api({ method: 'POST', url: '/auth/logout' })).statusCode).toBe(204);
    expect((await api({ url: '/auth/me' })).statusCode).toBe(401);
  });
});

describe('session rotation', () => {
  it('rotates the token and keeps the old one for a short grace period', async () => {
    const rotating = await createTestApp({ SESSION_ROTATE_SECONDS: '0' });
    try {
      const u = await signup(rotating, 'rot@example.com');
      const res = await as(rotating, u)({ url: '/auth/me' });
      expect(res.statusCode).toBe(200);
      const fresh = cookieFrom(res);
      expect(fresh).not.toBe(u.cookie);
      // Old cookie still works inside the grace window (parallel requests).
      expect((await as(rotating, u)({ url: '/auth/me' })).statusCode).toBe(200);
      expect((await as(rotating, { cookie: fresh })({ url: '/auth/me' })).statusCode).toBe(200);
    } finally {
      await rotating.close();
    }
  });
});

describe('login rate limit (Redis)', () => {
  it('returns 429 after 5 attempts per IP and email', async () => {
    const codes: number[] = [];
    for (let i = 0; i < 6; i++) codes.push((await login('brute@example.com', 'guess')).statusCode);
    expect(codes.slice(0, 5)).toEqual([401, 401, 401, 401, 401]);
    expect(codes[5]).toBe(429);
    // Another email from the same IP is not blocked.
    expect((await login('other@example.com', 'guess')).statusCode).toBe(401);
  });
});
