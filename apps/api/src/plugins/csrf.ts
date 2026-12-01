import fp from 'fastify-plugin';
import type { FastifyInstance } from 'fastify';
import { forbidden } from '../lib/errors.ts';
import { SESSION_COOKIE } from '../modules/auth/sessions.ts';

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

// CSRF defence: check the Origin header on every state-changing request.
// Browsers always send Origin on cross-origin POST/PATCH/DELETE and scripts cannot fake it.
// Together with SameSite=Lax cookies this blocks cross-site request forgery
// without a token round trip. See ADR 0004 for why we chose this over double-submit tokens.
export const csrfPlugin = fp(async (app: FastifyInstance, opts: { allowedOrigins: string[] }) => {
  const allowed = new Set(opts.allowedOrigins);
  app.addHook('onRequest', async (req) => {
    if (SAFE.has(req.method)) return;
    const origin = req.headers.origin;
    if (origin) {
      if (!allowed.has(origin)) throw forbidden(`Origin ${origin} is not allowed.`);
      return;
    }
    // No Origin: old browsers on same-origin requests, or a non-browser client (curl, a server).
    // A cookie-authenticated request must prove it is same-site.
    const hasSession = Boolean(req.cookies[SESSION_COOKIE]);
    if (hasSession && req.headers['sec-fetch-site'] !== 'same-origin') {
      throw forbidden('Missing Origin header on a cookie-authenticated request.');
    }
  });
});
