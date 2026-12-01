import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { LoginSchema, MeSchema, SignupSchema } from '@taskflow/contracts';
import { clearSessionCookie, requireUser, setSessionCookie } from '../../plugins/session.ts';
import type { AuthService } from './service.ts';
import type { SessionStore } from './sessions.ts';

export interface AuthRouteOptions {
  auth: AuthService;
  sessions: SessionStore;
  cookie: { ttlSeconds: number; secure: boolean };
  loginRateLimitMax: number;
}

export const authRoutes: FastifyPluginAsyncZod<AuthRouteOptions> = async (app, opts) => {
  const { auth, sessions, cookie } = opts;

  app.post(
    '/auth/signup',
    { schema: { tags: ['auth'], body: SignupSchema, response: { 201: MeSchema } } },
    async (req, reply) => {
      const user = await auth.signup(req.body);
      const token = await sessions.create(user.id, req.headers['user-agent']);
      setSessionCookie(reply, token, cookie);
      return reply
        .code(201)
        .send(await auth.me({ id: user.id, email: user.email, name: user.name }));
    },
  );

  app.post(
    '/auth/login',
    {
      schema: { tags: ['auth'], body: LoginSchema, response: { 200: MeSchema } },
      config: {
        // Per IP and email: slows password guessing for one account
        // without locking out a whole office behind one NAT address.
        rateLimit: {
          max: opts.loginRateLimitMax,
          timeWindow: '1 minute',
          keyGenerator: (req) => {
            const body = req.body as { email?: unknown } | undefined;
            const email = typeof body?.email === 'string' ? body.email.toLowerCase() : '';
            return `login:${req.ip}:${email}`;
          },
        },
      },
    },
    async (req, reply) => {
      const user = await auth.login(req.body);
      // A new session on login prevents session fixation.
      if (req.sessionId) await sessions.destroy(req.sessionId);
      const token = await sessions.create(user.id, req.headers['user-agent']);
      setSessionCookie(reply, token, cookie);
      return auth.me(user);
    },
  );

  app.post('/auth/logout', { schema: { tags: ['auth'] } }, async (req, reply) => {
    if (req.sessionId) await sessions.destroy(req.sessionId);
    clearSessionCookie(reply);
    return reply.code(204).send();
  });

  app.get('/auth/me', { schema: { tags: ['auth'], response: { 200: MeSchema } } }, async (req) =>
    auth.me(requireUser(req)),
  );
};
