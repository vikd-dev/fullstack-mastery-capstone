import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ORIGIN, createTestApp, signup, type TestContext, type TestUser } from './helpers.ts';

let ctx: TestContext;
let u: TestUser;
beforeAll(async () => {
  ctx = await createTestApp();
  u = await signup(ctx, 'sec@example.com');
});
afterAll(() => ctx.close());

const createProject = (headers: Record<string, string>) =>
  ctx.app.inject({
    method: 'POST',
    url: `/orgs/${u.orgId}/projects`,
    headers: { cookie: u.cookie, ...headers },
    payload: { name: 'P' },
  });

describe('CSRF (Origin check)', () => {
  it('allows a POST from the allowed origin', async () => {
    expect((await createProject({ origin: ORIGIN })).statusCode).toBe(201);
  });

  it('blocks a POST from another origin', async () => {
    const res = await createProject({ origin: 'https://evil.example.com' });
    expect(res.statusCode).toBe(403);
  });

  it('blocks a cookie POST without Origin unless Sec-Fetch-Site is same-origin', async () => {
    expect((await createProject({})).statusCode).toBe(403);
    expect((await createProject({ 'sec-fetch-site': 'same-origin' })).statusCode).toBe(201);
  });
});

describe('security headers and CORS', () => {
  it('sets helmet headers', async () => {
    const res = await ctx.app.inject({ url: '/health/live' });
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
    expect(res.headers['strict-transport-security']).toBeDefined();
  });

  it('answers a CORS preflight only for allowed origins', async () => {
    const ok = await ctx.app.inject({
      method: 'OPTIONS',
      url: '/auth/login',
      headers: { origin: ORIGIN, 'access-control-request-method': 'POST' },
    });
    expect(ok.headers['access-control-allow-origin']).toBe(ORIGIN);
    expect(ok.headers['access-control-allow-credentials']).toBe('true');
    const bad = await ctx.app.inject({
      method: 'OPTIONS',
      url: '/auth/login',
      headers: { origin: 'https://evil.example.com', 'access-control-request-method': 'POST' },
    });
    expect(bad.headers['access-control-allow-origin']).toBeUndefined();
  });
});
