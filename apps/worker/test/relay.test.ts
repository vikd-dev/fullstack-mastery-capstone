import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { channelForOrg, type DomainEvent } from '@taskflow/contracts';
import { outbox } from '@taskflow/db';
import { isNull } from '@taskflow/db/orm';
import { relayBatch, startRelay } from '../src/relay.ts';
import { REDIS_URL, insertOutbox, setupDb, taskCreatedEvent } from './helpers.ts';

let ctx: Awaited<ReturnType<typeof setupDb>>;
let queue: Queue<DomainEvent>;
let publisher: Redis;
let subscriber: Redis;

beforeAll(async () => {
  ctx = await setupDb();
  queue = new Queue<DomainEvent>('relay-test', {
    connection: { url: REDIS_URL, maxRetriesPerRequest: null },
  });
  await queue.obliterate({ force: true });
  publisher = new Redis(REDIS_URL);
  subscriber = new Redis(REDIS_URL);
});
afterAll(async () => {
  await queue.close();
  publisher.disconnect();
  subscriber.disconnect();
  await ctx.database.close();
});

const event = () => taskCreatedEvent({ ...ctx, assigneeId: ctx.assigneeId });

describe('outbox relay', () => {
  it('enqueues, publishes and marks rows once', async () => {
    const received: string[] = [];
    await subscriber.subscribe(channelForOrg(ctx.orgId));
    subscriber.on('message', (_c, msg) => received.push(JSON.parse(msg).id));

    const e1 = event();
    const e2 = event();
    await insertOutbox(ctx.database, e1);
    await insertOutbox(ctx.database, e2);

    expect(await relayBatch(ctx.database.db, { jobs: queue, publisher })).toBe(2);
    expect(await relayBatch(ctx.database.db, { jobs: queue, publisher })).toBe(0);

    await expect.poll(() => received).toEqual([e1.id, e2.id]);
    expect((await queue.getJob(e1.id))?.name).toBe('task.created');
    const left = await ctx.database.db.select().from(outbox).where(isNull(outbox.publishedAt));
    expect(left).toHaveLength(0);
  });

  it('does not create a second job for the same event id (at-least-once, deduplicated)', async () => {
    const e = event();
    await queue.add(e.type, e, { jobId: e.id });
    await queue.add(e.type, e, { jobId: e.id });
    const jobs = await queue.getJobs(['waiting']);
    expect(jobs.filter((j) => j.id === e.id)).toHaveLength(1);
  });

  it('keeps the rows when the publish fails, so the next pass retries', async () => {
    const e = event();
    await insertOutbox(ctx.database, e);
    const broken = { publish: async () => Promise.reject(new Error('redis down')) };
    await expect(relayBatch(ctx.database.db, { jobs: queue, publisher: broken })).rejects.toThrow(
      'redis down',
    );
    const left = await ctx.database.db.select().from(outbox).where(isNull(outbox.publishedAt));
    expect(left.map((r) => r.id)).toEqual([e.id]);
    expect(await relayBatch(ctx.database.db, { jobs: queue, publisher })).toBe(1);
  });

  it('the polling loop picks up new rows and stops cleanly', async () => {
    const seen: string[] = [];
    const loop = startRelay(
      ctx.database.db,
      {
        jobs: { add: async (_n, data) => seen.push(data.id) },
        publisher: { publish: async () => 1 },
      },
      { intervalMs: 20, onError: () => {} },
    );
    const e = event();
    await insertOutbox(ctx.database, e);
    await expect.poll(() => seen).toContain(e.id);
    await loop.stop();
  });
});
