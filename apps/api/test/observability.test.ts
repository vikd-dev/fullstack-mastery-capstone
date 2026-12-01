import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import Fastify from 'fastify';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import { healthRoutes } from '../src/routes/health.ts';
import { createTestApp, type TestContext } from './helpers.ts';

let ctx: TestContext;
beforeAll(async () => {
  ctx = await createTestApp();
});
afterAll(() => ctx.close());

describe('health and metrics', () => {
  it('GET /health/ready checks the database and Redis', async () => {
    const res = await ctx.app.inject({ url: '/health/ready' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ok', checks: { database: 'ok', redis: 'ok' } });
  });

  it('GET /metrics exposes RED metrics labelled by route pattern, not raw URL', async () => {
    await ctx.app.inject({ url: '/orgs/01900000-0000-7000-8000-000000000001/projects' });
    const res = await ctx.app.inject({ url: '/metrics' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/plain');
    expect(res.body).toContain(
      'taskflow_http_request_duration_seconds_count{method="GET",route="/orgs/:orgId/projects",status_code="401"} 1',
    );
    expect(res.body).toContain('taskflow_sse_connections 0');
    expect(res.body).toContain('taskflow_nodejs_eventloop_lag_seconds');
  });
});

describe('readiness when a dependency fails', () => {
  it('returns 503 and names the failing dependency', async () => {
    const app = Fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    await app.register(healthRoutes, {
      checks: [
        { name: 'database', check: async () => {} },
        { name: 'redis', check: () => Promise.reject(new Error('connect ECONNREFUSED')) },
      ],
    });
    const res = await app.inject({ url: '/health/ready' });
    expect(res.statusCode).toBe(503);
    expect(res.json()).toEqual({
      status: 'fail',
      checks: { database: 'ok', redis: 'connect ECONNREFUSED' },
    });
    await app.close();
  });
});
