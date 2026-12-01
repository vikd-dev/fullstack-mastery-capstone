import { fileURLToPath } from 'node:url';
import { z } from 'zod';

// Default data folder: <repo>/.data, shared with the worker.
const DATA = fileURLToPath(new URL('../../../.data/', import.meta.url));

// All configuration comes from environment variables.
// We parse them once, at startup, and fail fast if one is wrong.
const DEV_SIGNING_SECRET = 'dev-only-signing-secret-change-me-0000';

const EnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    HOST: z.string().default('127.0.0.1'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3700),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().positive().default(10_000),
    // memory:// | pglite://<dir> | postgres://user:pass@host:port/db
    // Default: the dev PGlite server (pnpm db), shared with the worker.
    DATABASE_URL: z.string().default('postgres://postgres:postgres@127.0.0.1:5570/postgres'),
    // "true"/"false", "1"/"0", "yes"/"no" -> boolean
    DB_MIGRATE_ON_START: z.stringbool().default(true),
    REDIS_URL: z.string().default('redis://127.0.0.1:6393'),
    // Browser origins allowed to call the API with cookies (CORS + CSRF Origin check).
    CORS_ORIGINS: z
      .string()
      .default('http://localhost:5700,http://127.0.0.1:5700')
      .transform((s) =>
        s
          .split(',')
          .map((o) => o.trim())
          .filter(Boolean),
      ),
    SESSION_TTL_SECONDS: z.coerce
      .number()
      .int()
      .positive()
      .default(7 * 24 * 3600),
    SESSION_ROTATE_SECONDS: z.coerce
      .number()
      .int()
      .nonnegative()
      .default(15 * 60),
    // Secure cookies need HTTPS. Local dev runs on http://localhost, so default to false.
    COOKIE_SECURE: z.stringbool().default(false),
    LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(5),
    FILES_DIR: z.string().default(`${DATA}files`),
    // HMAC key for signed download URLs. At least 32 characters.
    FILES_SIGNING_SECRET: z.string().min(32).default(DEV_SIGNING_SECRET),
    MAX_UPLOAD_BYTES: z.coerce
      .number()
      .int()
      .positive()
      .default(10 * 1024 * 1024),
    SSE_HEARTBEAT_MS: z.coerce.number().int().positive().default(15_000),
  })
  .refine((c) => c.NODE_ENV !== 'production' || c.FILES_SIGNING_SECRET !== DEV_SIGNING_SECRET, {
    path: ['FILES_SIGNING_SECRET'],
    message: 'Set a real secret in production',
  });

export type Config = z.infer<typeof EnvSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = EnvSchema.safeParse(env);
  if (!result.success) {
    const lines = result.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid environment configuration:\n${lines.join('\n')}`);
  }
  return result.data;
}
