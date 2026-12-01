import type { FastifyBaseLogger } from 'fastify';
import { Redis } from 'ioredis';

// One factory, so every Redis client gets the same safe options.
export function createRedis(url: string, name: string, log?: FastifyBaseLogger): Redis {
  const redis = new Redis(url, {
    connectionName: `taskflow-${name}`,
    // Fail a command fast instead of queueing it forever when Redis is down.
    maxRetriesPerRequest: 2,
    connectTimeout: 2_000,
    lazyConnect: false,
  });
  // Without an "error" listener ioredis prints "Unhandled error event" for every retry.
  redis.on('error', (err) => log?.warn({ err, redis: name }, 'redis connection error'));
  return redis;
}
