import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { pino } from 'pino';
import type { DomainEvent } from '@taskflow/contracts';
import { createDatabase, outbox, waitForDatabase } from '@taskflow/db';
import { loadConfig } from './config.ts';
import { createProcessor } from './jobs.ts';
import { startRelay } from './relay.ts';

const config = loadConfig();
const QUEUE_NAME = config.QUEUE_NAME;
const log = pino({ level: config.LOG_LEVEL, base: { service: 'worker' } });

const database = createDatabase(config.DATABASE_URL, { poolMax: 5 });
await waitForDatabase(database);
// The API applies migrations at startup. Wait until the outbox table exists.
for (;;) {
  try {
    await database.db.select({ id: outbox.id }).from(outbox).limit(1);
    break;
  } catch {
    log.info('waiting for migrations (start the API)');
    await new Promise((r) => setTimeout(r, 1000));
  }
}

// BullMQ needs maxRetriesPerRequest: null: its blocking commands must wait, not fail.
const connection = { url: config.REDIS_URL, maxRetriesPerRequest: null };
const queue = new Queue<DomainEvent>(QUEUE_NAME, {
  connection,
  defaultJobOptions: {
    attempts: 5,
    backoff: { type: 'exponential', delay: 1000 },
    removeOnComplete: { count: 1000 },
    removeOnFail: { count: 5000 },
  },
});
const publisher = new Redis(config.REDIS_URL, { connectionName: 'taskflow-worker-pub' });

const processEvent = createProcessor({
  db: database.db,
  mailboxDir: config.MAILBOX_DIR,
  filesDir: config.FILES_DIR,
});
const worker = new Worker<DomainEvent>(QUEUE_NAME, (job) => processEvent(job.data), {
  connection,
  concurrency: config.WORKER_CONCURRENCY,
});
worker.on('completed', (job, result) =>
  log.info({ jobId: job.id, name: job.name, result }, 'job done'),
);
worker.on('failed', (job, err) =>
  log.warn({ jobId: job?.id, name: job?.name, attempts: job?.attemptsMade, err }, 'job failed'),
);

const relay = startRelay(
  database.db,
  { jobs: queue, publisher },
  { intervalMs: config.RELAY_INTERVAL_MS, onError: (err) => log.error({ err }, 'relay failed') },
);
log.info({ queue: QUEUE_NAME }, 'worker started');

let stopping = false;
async function shutdown(signal: string): Promise<void> {
  if (stopping) return;
  stopping = true;
  log.info({ signal }, 'shutdown started');
  await relay.stop(); // stop reading the outbox
  await worker.close(); // wait for running jobs to finish; take no new ones
  await queue.close();
  await publisher.quit();
  await database.close();
  log.info('shutdown complete');
  process.exit(0);
}
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
