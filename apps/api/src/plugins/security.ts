import fp from 'fastify-plugin';
import type { FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import type { Redis } from 'ioredis';

export const securityPlugin = fp(
  async (app: FastifyInstance, opts: { corsOrigins: string[]; redis: Redis }) => {
    await app.register(cookie);
    // Security headers: HSTS, X-Content-Type-Options, frame-ancestors, CSP...
    // The CSP allows the inline styles and data: images that Swagger UI needs.
    await app.register(helmet, {
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:'],
        },
      },
    });
    await app.register(cors, {
      origin: opts.corsOrigins,
      credentials: true, // allow cookies on cross-origin requests from the allowlist
      methods: ['GET', 'POST', 'PATCH', 'DELETE'],
      exposedHeaders: ['etag', 'location', 'x-request-id'],
    });
    // global: false -> only routes with config.rateLimit are limited.
    // preHandler hook -> the body is parsed, so keyGenerator can use the email.
    // Redis store -> the count is shared by every API instance.
    await app.register(rateLimit, {
      global: false,
      hook: 'preHandler',
      redis: opts.redis,
      nameSpace: 'taskflow:rl:',
      skipOnError: false,
    });
  },
);
