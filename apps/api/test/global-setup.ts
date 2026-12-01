import { spawn, type ChildProcess } from 'node:child_process';
import { Redis } from 'ioredis';

// Vitest runs this once before all test files of this package.
// It starts a throw-away Redis on port 6394 (no persistence) and stops it at the end.
// You can also use Docker instead: docker run -p 6394:6379 redis:7
export const TEST_REDIS_PORT = 6394;
const REDIS_BIN = process.env.REDIS_SERVER_BIN ?? 'redis-server';

let child: ChildProcess | undefined;

async function ping(): Promise<boolean> {
  const r = new Redis(TEST_REDIS_PORT, '127.0.0.1', {
    lazyConnect: true,
    maxRetriesPerRequest: 0,
    retryStrategy: () => null,
  });
  r.on('error', () => {}); // "not running yet" is an expected answer here
  try {
    await r.connect();
    return (await r.ping()) === 'PONG';
  } catch {
    return false;
  } finally {
    r.disconnect();
  }
}

export async function setup(): Promise<void> {
  if (!(await ping())) {
    child = spawn(
      REDIS_BIN,
      ['--port', String(TEST_REDIS_PORT), '--save', '', '--appendonly', 'no'],
      { stdio: 'ignore' },
    );
    for (let i = 0; i < 50 && !(await ping()); i++) await new Promise((r) => setTimeout(r, 100));
  }
  const r = new Redis(TEST_REDIS_PORT, '127.0.0.1');
  await r.flushall();
  r.disconnect();
}

export async function teardown(): Promise<void> {
  child?.kill('SIGTERM');
}
