import { fileURLToPath } from 'node:url';
import { z } from 'zod';

// Default data folder: <repo>/.data, the same folder the API uses.
const DATA = fileURLToPath(new URL('../../../.data/', import.meta.url));

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  DATABASE_URL: z.string().default('postgres://postgres:postgres@127.0.0.1:5570/postgres'),
  REDIS_URL: z.string().default('redis://127.0.0.1:6393'),
  MAILBOX_DIR: z.string().default(`${DATA}mailbox`),
  FILES_DIR: z.string().default(`${DATA}files`),
  RELAY_INTERVAL_MS: z.coerce.number().int().positive().default(200),
  WORKER_CONCURRENCY: z.coerce.number().int().positive().default(5),
  // A separate queue name lets two stacks (dev and e2e) share one Redis without stealing jobs.
  QUEUE_NAME: z.string().default('events'),
});
export type WorkerConfig = z.infer<typeof EnvSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): WorkerConfig {
  const r = EnvSchema.safeParse(env);
  if (!r.success) {
    const lines = r.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid environment configuration:\n${lines.join('\n')}`);
  }
  return r.data;
}
