import { z } from 'zod';

// All configuration comes from environment variables.
// We parse them once, at startup, and fail fast if one is wrong.
const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3700),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().positive().default(10_000),
  // memory:// | pglite://<dir> | postgres://user:pass@host:port/db
  DATABASE_URL: z.string().default('pglite://.data/pglite'),
  // "true"/"false", "1"/"0", "yes"/"no" -> boolean
  DB_MIGRATE_ON_START: z.stringbool().default(true),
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
