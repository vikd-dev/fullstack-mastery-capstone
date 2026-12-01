import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Queue, QueueEvents, Worker } from 'bullmq';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { DomainEvent } from '@taskflow/contracts';
import { attachments, outbox, uuidv7 } from '@taskflow/db';
import { eq } from '@taskflow/db/orm';
import { createProcessor } from '../src/jobs.ts';
import { REDIS_URL, setupDb, taskCreatedEvent, tempDir } from './helpers.ts';

let ctx: Awaited<ReturnType<typeof setupDb>>;
let mailboxDir: string;
let filesDir: string;
let processEvent: ReturnType<typeof createProcessor>;

beforeAll(async () => {
  ctx = await setupDb();
  mailboxDir = await tempDir('mail');
  filesDir = await tempDir('files');
  processEvent = createProcessor({ db: ctx.database.db, mailboxDir, filesDir });
});
afterAll(() => ctx.database.close());

describe('notification job', () => {
  it('mails the assignee once, even when the job runs twice', async () => {
    const e = taskCreatedEvent({ ...ctx, assigneeId: ctx.assigneeId });
    expect(await processEvent(e)).toEqual({ action: 'mail', result: 'sent' });
    expect(await processEvent(e)).toEqual({ action: 'mail', result: 'duplicate' });
    const log = await readFile(join(mailboxDir, 'mailbox.log'), 'utf8');
    expect(log.trim().split('\n')).toHaveLength(1);
    expect(log).toContain('to=assignee@example.com');
  });

  it('does not mail people about their own actions', async () => {
    const e = taskCreatedEvent({ ...ctx, assigneeId: ctx.actorId });
    expect(await processEvent(e)).toMatchObject({ action: 'skip' });
  });
});

describe('attachment job', () => {
  it('hashes the file, marks it ready and writes attachment.ready to the outbox', async () => {
    const id = uuidv7();
    const storageKey = join(ctx.orgId, id);
    await mkdir(join(filesDir, ctx.orgId), { recursive: true });
    await writeFile(join(filesDir, storageKey), 'hello attachment');
    await ctx.database.db.insert(attachments).values({
      id,
      orgId: ctx.orgId,
      taskId: ctx.taskId,
      filename: 'a.txt',
      contentType: 'text/plain',
      sizeBytes: 16,
      storageKey,
    });
    const event: DomainEvent = {
      id: uuidv7(),
      type: 'attachment.uploaded',
      orgId: ctx.orgId,
      actorId: ctx.actorId,
      occurredAt: new Date().toISOString(),
      data: {
        storageKey,
        attachment: {
          id,
          taskId: ctx.taskId,
          filename: 'a.txt',
          contentType: 'text/plain',
          sizeBytes: 16,
          sha256: null,
          status: 'pending',
          createdAt: new Date().toISOString(),
        },
      },
    };
    const expected = createHash('sha256').update('hello attachment').digest('hex');
    expect(await processEvent(event)).toEqual({ action: 'attachment', sha256: expected });
    const [row] = await ctx.database.db.select().from(attachments).where(eq(attachments.id, id));
    expect(row).toMatchObject({ status: 'ready', sha256: expected });
    const ready = await ctx.database.db
      .select()
      .from(outbox)
      .where(eq(outbox.type, 'attachment.ready'));
    expect(ready).toHaveLength(1);
  });
});

describe('BullMQ worker', () => {
  it('runs the processor for a queued job', async () => {
    const name = `jobs-test-${uuidv7()}`;
    const connection = { url: REDIS_URL, maxRetriesPerRequest: null };
    const queue = new Queue<DomainEvent>(name, { connection });
    const events = new QueueEvents(name, { connection });
    const worker = new Worker<DomainEvent>(name, (job) => processEvent(job.data), { connection });
    try {
      await events.waitUntilReady();
      const e = taskCreatedEvent({ ...ctx, assigneeId: ctx.assigneeId });
      const job = await queue.add(e.type, e, { jobId: e.id });
      const result = await job.waitUntilFinished(events, 10_000);
      expect(result).toEqual({ action: 'mail', result: 'sent' });
      const files = await readdir(mailboxDir);
      expect(files).toContain(`${e.id}-${ctx.assigneeId}.json`);
    } finally {
      await worker.close();
      await events.close();
      await queue.obliterate({ force: true });
      await queue.close();
    }
  });
});
