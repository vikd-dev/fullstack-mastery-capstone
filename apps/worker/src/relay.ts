import { channelForOrg, type DomainEvent } from '@taskflow/contracts';
import { outbox, type Db } from '@taskflow/db';
import { asc, inArray, isNull, sql } from '@taskflow/db/orm';

// The two things the relay needs. BullMQ's Queue and ioredis match these shapes;
// tests can pass small fakes.
export interface JobSink {
  add(name: string, data: DomainEvent, opts: { jobId: string }): Promise<unknown>;
}
export interface Publisher {
  publish(channel: string, message: string): Promise<unknown>;
}

// One relay pass:
// 1. Lock up to batchSize unpublished rows. SKIP LOCKED lets two relays run side by side
//    without waiting on, or double-sending, the same rows.
// 2. Enqueue a job per event (jobId = event id, so BullMQ drops a duplicate add).
// 3. Publish to Redis for live updates.
// 4. Mark the rows published and commit.
// A crash between 2 and 4 sends the event again on the next pass: AT-LEAST-ONCE delivery.
// Consumers must be idempotent.
export async function relayBatch(
  db: Db,
  deps: { jobs: JobSink; publisher: Publisher },
  batchSize = 100,
): Promise<number> {
  return db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(outbox)
      .where(isNull(outbox.publishedAt))
      .orderBy(asc(outbox.id))
      .limit(batchSize)
      .for('update', { skipLocked: true });
    if (rows.length === 0) return 0;

    for (const row of rows) {
      const event = row.payload as DomainEvent;
      await deps.jobs.add(event.type, event, { jobId: event.id });
      await deps.publisher.publish(channelForOrg(event.orgId), JSON.stringify(event));
    }
    await tx
      .update(outbox)
      .set({ publishedAt: sql`now()` })
      .where(
        inArray(
          outbox.id,
          rows.map((r) => r.id),
        ),
      );
    return rows.length;
  });
}

export interface RelayLoop {
  stop(): Promise<void>;
}

// Poll the outbox. A full batch means "there may be more": run again at once.
// An empty or partial batch means "caught up": sleep intervalMs.
// (Production option: LISTEN/NOTIFY to wake up early instead of polling.)
export function startRelay(
  db: Db,
  deps: { jobs: JobSink; publisher: Publisher },
  opts: { intervalMs: number; onError: (err: unknown) => void; batchSize?: number },
): RelayLoop {
  const state = { running: true };
  let timer: NodeJS.Timeout | undefined;
  let wake: (() => void) | undefined;
  const batchSize = opts.batchSize ?? 100;

  const done = (async () => {
    while (state.running) {
      let n = 0;
      try {
        n = await relayBatch(db, deps, batchSize);
      } catch (err) {
        opts.onError(err);
      }
      if (n < batchSize && state.running) {
        await new Promise<void>((resolve) => {
          wake = resolve;
          timer = setTimeout(resolve, opts.intervalMs);
        });
      }
    }
  })();

  return {
    async stop() {
      state.running = false;
      if (timer) clearTimeout(timer);
      wake?.();
      await done;
    },
  };
}
