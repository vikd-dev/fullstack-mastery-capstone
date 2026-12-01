import fp from 'fastify-plugin';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { unauthorized } from '../lib/errors.ts';

declare module 'fastify' {
  interface FastifyRequest {
    actorId: string | null;
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// STAGE 2 STUB. The caller says who it is in an X-User-Id header.
// This is NOT authentication. Stage 3 replaces it with a session cookie.
export const actorPlugin = fp(async (app: FastifyInstance) => {
  app.decorateRequest('actorId', null);
  app.addHook('onRequest', async (req) => {
    const h = req.headers['x-user-id'];
    req.actorId = typeof h === 'string' && UUID.test(h) ? h : null;
  });
});

export function requireActor(req: FastifyRequest): string {
  if (!req.actorId) throw unauthorized('Send X-User-Id (stage 2 stub).');
  return req.actorId;
}
