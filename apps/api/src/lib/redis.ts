import { Redis } from 'ioredis';

// One factory, so every Redis client gets the same safe options.
export function createRedis(url: string, name: string): Redis {
  return new Redis(url, {
    connectionName: `taskflow-${name}`,
    // Fail a command fast instead of queueing it forever when Redis is down.
    maxRetriesPerRequest: 2,
    connectTimeout: 2_000,
    lazyConnect: false,
  });
}
