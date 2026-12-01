import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { conflict } from '../src/lib/errors.ts';

let app: FastifyInstance;

beforeAll(async () => {
  app = await buildApp(
    loadConfig({
      LOG_LEVEL: 'silent',
      DATABASE_URL: 'memory://',
      REDIS_URL: 'redis://127.0.0.1:6394',
    }),
  );
  // Test-only routes that exercise the error handler.
  const typed = app.withTypeProvider<ZodTypeProvider>();
  typed.post(
    '/test/echo',
    { schema: { body: z.object({ name: z.string().min(2) }) } },
    async (req) => ({ hello: req.body.name }),
  );
  typed.get('/test/conflict', async () => {
    throw conflict('Already exists.');
  });
  typed.get('/test/boom', async () => {
    throw new Error('secret SQL text');
  });
  await app.ready();
});
afterAll(() => app.close());

describe('app skeleton', () => {
  it('GET /health/live returns ok', async () => {
    const res = await app.inject({ method: 'GET', url: '/health/live' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ok' });
  });

  it('echoes a safe incoming X-Request-Id', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/health/live',
      headers: { 'x-request-id': 'abc-123' },
    });
    expect(res.headers['x-request-id']).toBe('abc-123');
  });

  it('replaces an unsafe X-Request-Id', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/health/live',
      headers: { 'x-request-id': 'bad id with spaces' },
    });
    expect(res.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('returns problem+json for validation errors', async () => {
    const res = await app.inject({ method: 'POST', url: '/test/echo', payload: { name: 'x' } });
    expect(res.statusCode).toBe(400);
    expect(res.headers['content-type']).toContain('application/problem+json');
    const body = res.json();
    expect(body.title).toBe('Validation Failed');
    expect(body.errors[0].path).toBe('body/name');
  });

  it('maps AppError to its status', async () => {
    const res = await app.inject({ method: 'GET', url: '/test/conflict' });
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ status: 409, title: 'Conflict', detail: 'Already exists.' });
  });

  it('hides internal error messages', async () => {
    const res = await app.inject({ method: 'GET', url: '/test/boom' });
    expect(res.statusCode).toBe(500);
    expect(res.body).not.toContain('secret SQL');
  });

  it('returns problem+json for unknown routes', async () => {
    const res = await app.inject({ method: 'GET', url: '/nope' });
    expect(res.statusCode).toBe(404);
    expect(res.json().title).toBe('Not Found');
  });
});
