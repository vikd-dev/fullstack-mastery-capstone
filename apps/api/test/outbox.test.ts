import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { outbox } from '@taskflow/db';
import { asc } from '@taskflow/db/orm';
import { as, createTestApp, signup, type TestContext, type TestUser } from './helpers.ts';

let ctx: TestContext;
let u: TestUser;
let projectId: string;

beforeAll(async () => {
  ctx = await createTestApp();
  u = await signup(ctx, 'out@example.com');
  const p = await as(
    ctx,
    u,
  )({
    method: 'POST',
    url: `/orgs/${u.orgId}/projects`,
    payload: { name: 'P' },
  });
  projectId = p.json().id;
});
afterAll(() => ctx.close());

const allEvents = () => ctx.database.db.select().from(outbox).orderBy(asc(outbox.id));

describe('transactional outbox', () => {
  it('writes the task and its event in the same transaction', async () => {
    const before = (await allEvents()).length;
    const res = await as(
      ctx,
      u,
    )({
      method: 'POST',
      url: `/orgs/${u.orgId}/projects/${projectId}/tasks`,
      payload: { title: 'Ship it' },
    });
    expect(res.statusCode).toBe(201);
    const events = await allEvents();
    expect(events).toHaveLength(before + 1);
    expect(events.at(-1)).toMatchObject({
      type: 'task.created',
      orgId: u.orgId,
      publishedAt: null,
    });
  });

  it('writes no event when the change fails (rollback)', async () => {
    const before = (await allEvents()).length;
    const res = await as(
      ctx,
      u,
    )({
      method: 'POST',
      url: `/orgs/${u.orgId}/projects/00000000-0000-4000-8000-000000000000/tasks`,
      payload: { title: 'Nope' },
    });
    expect(res.statusCode).toBe(404);
    expect(await allEvents()).toHaveLength(before);
  });

  it('records which fields changed and shows them in the activity feed', async () => {
    const t = await as(
      ctx,
      u,
    )({
      method: 'POST',
      url: `/orgs/${u.orgId}/projects/${projectId}/tasks`,
      payload: { title: 'Move me' },
    });
    await as(
      ctx,
      u,
    )({
      method: 'PATCH',
      url: `/orgs/${u.orgId}/tasks/${t.json().id}`,
      headers: { 'if-match': '"1"' },
      payload: { status: 'done' },
    });
    const last = (await allEvents()).at(-1)!;
    expect(last.type).toBe('task.updated');
    expect((last.payload as { data: { changed: string[] } }).data.changed).toEqual(['status']);

    const feed = await as(ctx, u)({ url: `/orgs/${u.orgId}/activity?limit=1` });
    expect(feed.json().items[0].summary).toBe('moved "Move me" from todo to done');
  });
});
