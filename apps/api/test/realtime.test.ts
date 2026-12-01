import { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase, type Database } from '@taskflow/db';
import { relayBatch } from '@taskflow/worker/relay';
import { ORIGIN, createTestApp, signup, type TestContext, type TestUser } from './helpers.ts';

// Two API instances (A on 3704, B on 3705) share one database and one Redis,
// like two pods behind a load balancer. A browser on B must see a change made on A.
let database: Database;
let a: TestContext;
let b: TestContext;
let u: TestUser;
let publisher: Redis;

beforeAll(async () => {
  database = createDatabase('memory://');
  await database.migrate();
  a = await createTestApp({}, { database });
  b = await createTestApp({}, { database });
  await a.app.listen({ port: 3704, host: '127.0.0.1' });
  await b.app.listen({ port: 3705, host: '127.0.0.1' });
  u = await signup(a, 'live@example.com');
  publisher = new Redis('redis://127.0.0.1:6394');
});
afterAll(async () => {
  publisher.disconnect();
  await a.close();
  await b.close();
  await database.close();
});

// A minimal SSE reader on top of fetch: split the stream on blank lines.
async function openStream(port: number, signal: AbortSignal) {
  const res = await fetch(`http://127.0.0.1:${port}/orgs/${u.orgId}/events`, {
    headers: { cookie: u.cookie },
    signal,
  });
  const events: { event: string; data: string }[] = [];
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  void (async () => {
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) return;
        buffer += value;
        let i: number;
        while ((i = buffer.indexOf('\n\n')) >= 0) {
          const block = buffer.slice(0, i);
          buffer = buffer.slice(i + 2);
          const event = /^event: (.*)$/m.exec(block)?.[1];
          const data = /^data: (.*)$/m.exec(block)?.[1];
          if (event && data) events.push({ event, data });
        }
      }
    } catch {
      // aborted
    }
  })();
  return { res, events };
}

describe('live updates over SSE + Redis pub/sub', () => {
  it('rejects anonymous subscribers', async () => {
    const res = await fetch(`http://127.0.0.1:3705/orgs/${u.orgId}/events`);
    expect(res.status).toBe(401);
  });

  it('a task created on instance A reaches a browser connected to instance B', async () => {
    const abort = new AbortController();
    try {
      const stream = await openStream(3705, abort.signal);
      expect(stream.res.headers.get('content-type')).toContain('text/event-stream');
      await expect.poll(() => stream.events.map((e) => e.event)).toContain('ready');

      // Write through instance A (HTTP, real port).
      const p = await fetch(`http://127.0.0.1:3704/orgs/${u.orgId}/projects`, {
        method: 'POST',
        headers: { cookie: u.cookie, origin: ORIGIN, 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'Live' }),
      });
      const projectId = ((await p.json()) as { id: string }).id;
      await fetch(`http://127.0.0.1:3704/orgs/${u.orgId}/projects/${projectId}/tasks`, {
        method: 'POST',
        headers: { cookie: u.cookie, origin: ORIGIN, 'content-type': 'application/json' },
        body: JSON.stringify({ title: 'Seen everywhere' }),
      });

      // Nothing arrives until the outbox relay (the worker) runs.
      await new Promise((r) => setTimeout(r, 100));
      expect(stream.events.map((e) => e.event)).not.toContain('task.created');

      await relayBatch(database.db, { jobs: { add: async () => undefined }, publisher });

      await expect.poll(() => stream.events.find((e) => e.event === 'task.created')).toBeDefined();
      const created = stream.events.find((e) => e.event === 'task.created')!;
      expect(JSON.parse(created.data).data.task.title).toBe('Seen everywhere');
    } finally {
      abort.abort();
    }
  });

  it('closes open SSE streams when the server shuts down', async () => {
    const extra = await createTestApp({}, { database });
    await extra.app.listen({ port: 3706, host: '127.0.0.1' });
    const stream = await openStream(3706, new AbortController().signal);
    await expect.poll(() => stream.events.length).toBeGreaterThan(0);
    // Without the preClose hook this would hang until the test times out.
    await extra.close();
  });
});
