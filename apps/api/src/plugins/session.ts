import fp from 'fastify-plugin';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { User } from '@taskflow/contracts';
import { unauthorized } from '../lib/errors.ts';
import { SESSION_COOKIE, type SessionStore } from '../modules/auth/sessions.ts';

declare module 'fastify' {
  interface FastifyRequest {
    user: User | null;
    sessionId: string | null;
  }
}

export interface SessionPluginOptions {
  store: SessionStore;
  ttlSeconds: number;
  rotateSeconds: number;
  secureCookie: boolean;
}

export function setSessionCookie(
  reply: FastifyReply,
  token: string,
  opts: { ttlSeconds: number; secure: boolean },
): void {
  reply.setCookie(SESSION_COOKIE, token, {
    httpOnly: true, // JavaScript cannot read it, so XSS cannot steal it
    sameSite: 'lax', // not sent on cross-site POST/fetch; sent on top-level GET links
    secure: opts.secure, // HTTPS only in production
    path: '/',
    maxAge: opts.ttlSeconds,
  });
}

export function clearSessionCookie(reply: FastifyReply): void {
  reply.clearCookie(SESSION_COOKIE, { path: '/' });
}

// Reads the session cookie on every request and sets req.user.
// It does not reject anonymous requests; routes call requireUser() for that.
export const sessionPlugin = fp(async (app: FastifyInstance, opts: SessionPluginOptions) => {
  app.decorateRequest('user', null);
  app.decorateRequest('sessionId', null);

  app.addHook('onRequest', async (req, reply) => {
    const token = req.cookies[SESSION_COOKIE];
    if (!token) return;
    const session = await opts.store.resolve(token);
    if (!session) {
      clearSessionCookie(reply);
      return;
    }
    req.user = session.user;
    req.sessionId = session.sessionId;

    const ageSeconds = (Date.now() - session.createdAt.getTime()) / 1000;
    if (ageSeconds >= opts.rotateSeconds) {
      const fresh = await opts.store.rotate(session, req.headers['user-agent']);
      setSessionCookie(reply, fresh, { ttlSeconds: opts.ttlSeconds, secure: opts.secureCookie });
    }
  });
});

export function requireUser(req: FastifyRequest): User {
  if (!req.user) throw unauthorized('Log in first.');
  return req.user;
}
