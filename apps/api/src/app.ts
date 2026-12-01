import { randomUUID } from 'node:crypto';
import Fastify, { type FastifyInstance } from 'fastify';
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import type { Config } from './config.ts';
import { createDatabase, type Database } from './db/client.ts';
import { createRedis } from './lib/redis.ts';
import { createAccess } from './modules/access.ts';
import { authRoutes } from './modules/auth/routes.ts';
import { createAuthService } from './modules/auth/service.ts';
import { createSessionStore } from './modules/auth/sessions.ts';
import { orgRoutes } from './modules/orgs/routes.ts';
import { createOrgService } from './modules/orgs/service.ts';
import { csrfPlugin } from './plugins/csrf.ts';
import { securityPlugin } from './plugins/security.ts';
import { sessionPlugin } from './plugins/session.ts';
import { projectRoutes } from './modules/projects/routes.ts';
import { createProjectService } from './modules/projects/service.ts';
import { taskRoutes } from './modules/tasks/routes.ts';
import { createTaskService } from './modules/tasks/service.ts';
import { errorHandlerPlugin } from './plugins/error-handler.ts';
import { openapiPlugin } from './plugins/openapi.ts';
import { healthRoutes } from './routes/health.ts';

export interface AppDeps {
  // Tests pass their own database. Otherwise the app opens DATABASE_URL.
  database?: Database;
}

const REQUEST_ID = /^[A-Za-z0-9._-]{1,64}$/;

export async function buildApp(config: Config, deps: AppDeps = {}): Promise<FastifyInstance> {
  const app = Fastify({
    logger: {
      level: config.LOG_LEVEL,
      // Never log credentials or session cookies.
      redact: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
    },
    // Use the caller's X-Request-Id when it is safe; else make a new one.
    requestIdHeader: false,
    genReqId: (req) => {
      const incoming = req.headers['x-request-id'];
      return typeof incoming === 'string' && REQUEST_ID.test(incoming) ? incoming : randomUUID();
    },
  }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  // Echo the request id so clients and logs can be joined.
  app.addHook('onSend', async (req, reply) => {
    reply.header('x-request-id', req.id);
  });

  // Composition root: build every dependency here, once, and pass it down.
  const database = deps.database ?? createDatabase(config.DATABASE_URL);
  if (!deps.database) app.addHook('onClose', () => database.close());
  if (config.DB_MIGRATE_ON_START) await database.migrate();

  const redis = createRedis(config.REDIS_URL, 'api');
  app.addHook('onClose', async () => {
    await redis.quit();
  });

  const db = database.db;
  const sessions = createSessionStore(db, { ttlSeconds: config.SESSION_TTL_SECONDS });
  const access = createAccess(db);
  const auth = createAuthService(db);
  const orgs = createOrgService(db);
  const projects = createProjectService(db);
  const tasks = createTaskService(db);

  await app.register(errorHandlerPlugin);
  await app.register(securityPlugin, { corsOrigins: config.CORS_ORIGINS, redis });
  await app.register(csrfPlugin, { allowedOrigins: config.CORS_ORIGINS });
  await app.register(sessionPlugin, {
    store: sessions,
    ttlSeconds: config.SESSION_TTL_SECONDS,
    rotateSeconds: config.SESSION_ROTATE_SECONDS,
    secureCookie: config.COOKIE_SECURE,
  });
  await app.register(openapiPlugin);
  await app.register(healthRoutes);
  await app.register(authRoutes, {
    auth,
    sessions,
    cookie: { ttlSeconds: config.SESSION_TTL_SECONDS, secure: config.COOKIE_SECURE },
    loginRateLimitMax: config.LOGIN_RATE_LIMIT_MAX,
  });
  await app.register(orgRoutes, { orgs, access });
  await app.register(projectRoutes, { projects, access });
  await app.register(taskRoutes, { tasks, access });

  return app;
}
