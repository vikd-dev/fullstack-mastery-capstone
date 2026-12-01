import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, seedOrg, type TestContext } from './helpers.ts';

let ctx: TestContext;
let orgId: string;
let ownerId: string;
let otherOrgId: string;
let headers: Record<string, string>;

beforeAll(async () => {
  ctx = await createTestApp();
  const a = await seedOrg(ctx.database, [{ email: 'ann@example.com', role: 'owner' }]);
  const b = await seedOrg(ctx.database, [{ email: 'bob@example.com', role: 'owner' }]);
  orgId = a.orgId;
  ownerId = a.userIds['ann@example.com']!;
  otherOrgId = b.orgId;
  headers = { 'x-user-id': ownerId };
});
afterAll(() => ctx.close());

async function createProject(name: string) {
  const res = await ctx.app.inject({
    method: 'POST',
    url: `/orgs/${orgId}/projects`,
    headers,
    payload: { name },
  });
  expect(res.statusCode).toBe(201);
  return res.json<{ id: string }>();
}

async function createTask(projectId: string, title: string, extra: Record<string, string> = {}) {
  return ctx.app.inject({
    method: 'POST',
    url: `/orgs/${orgId}/projects/${projectId}/tasks`,
    headers: { ...headers, ...extra },
    payload: { title },
  });
}

describe('projects', () => {
  it('creates a project and returns Location', async () => {
    const res = await ctx.app.inject({
      method: 'POST',
      url: `/orgs/${orgId}/projects`,
      headers,
      payload: { name: 'Website' },
    });
    expect(res.statusCode).toBe(201);
    expect(res.headers.location).toMatch(new RegExp(`^/orgs/${orgId}/projects/`));
    expect(res.json()).toMatchObject({ name: 'Website', description: '' });
  });

  it('paginates with an opaque cursor, newest first, no duplicates', async () => {
    for (let i = 0; i < 5; i++) await createProject(`P${i}`);
    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const qs: string = cursor ? `&cursor=${cursor}` : '';
      const res = await ctx.app.inject({ url: `/orgs/${orgId}/projects?limit=2${qs}` });
      const body = res.json<{ items: { id: string }[]; nextCursor: string | null }>();
      seen.push(...body.items.map((p) => p.id));
      cursor = body.nextCursor;
      pages++;
    } while (cursor);
    expect(seen).toHaveLength(6);
    expect(new Set(seen).size).toBe(6);
    expect(seen.toSorted().toReversed()).toEqual(seen);
    expect(pages).toBe(3);
  });

  it('rejects a broken cursor with 400', async () => {
    const res = await ctx.app.inject({ url: `/orgs/${orgId}/projects?cursor=nope` });
    expect(res.statusCode).toBe(400);
  });

  it('does not show a project to another org', async () => {
    const p = await createProject('Secret');
    const res = await ctx.app.inject({ url: `/orgs/${otherOrgId}/projects/${p.id}` });
    expect(res.statusCode).toBe(404);
  });
});

describe('tasks', () => {
  it('creates a task with ETag and version 1', async () => {
    const p = await createProject('Board');
    const res = await createTask(p.id, 'First');
    expect(res.statusCode).toBe(201);
    expect(res.headers.etag).toBe('"1"');
    expect(res.json()).toMatchObject({ title: 'First', status: 'todo', version: 1 });
  });

  it('replays the same response for the same Idempotency-Key', async () => {
    const p = await createProject('Idem');
    const key = { 'idempotency-key': 'key-12345678' };
    const first = await createTask(p.id, 'Only once', key);
    const second = await createTask(p.id, 'Only once', key);
    expect(second.statusCode).toBe(201);
    expect(second.headers['idempotent-replayed']).toBe('true');
    expect(second.json().id).toBe(first.json().id);

    const list = await ctx.app.inject({ url: `/orgs/${orgId}/projects/${p.id}/tasks` });
    expect(list.json().items).toHaveLength(1);
  });

  it('rejects a reused Idempotency-Key with a different body (422)', async () => {
    const p = await createProject('Idem2');
    const key = { 'idempotency-key': 'key-abcdefgh' };
    await createTask(p.id, 'A', key);
    const res = await createTask(p.id, 'B', key);
    expect(res.statusCode).toBe(422);
  });

  it('updates with If-Match and bumps the version', async () => {
    const p = await createProject('Cas');
    const t = (await createTask(p.id, 'Move me')).json<{ id: string }>();
    const res = await ctx.app.inject({
      method: 'PATCH',
      url: `/orgs/${orgId}/tasks/${t.id}`,
      headers: { ...headers, 'if-match': '"1"' },
      payload: { status: 'in_progress' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers.etag).toBe('"2"');
    expect(res.json()).toMatchObject({ status: 'in_progress', version: 2 });
  });

  it('returns 412 when the version is stale (lost update prevented)', async () => {
    const p = await createProject('Cas2');
    const t = (await createTask(p.id, 'Race')).json<{ id: string }>();
    const patch = (ifMatch: string, status: string) =>
      ctx.app.inject({
        method: 'PATCH',
        url: `/orgs/${orgId}/tasks/${t.id}`,
        headers: { ...headers, 'if-match': ifMatch },
        payload: { status },
      });
    expect((await patch('"1"', 'done')).statusCode).toBe(200);
    const stale = await patch('"1"', 'todo');
    expect(stale.statusCode).toBe(412);
    expect(stale.json().detail).toContain('current version is 2');
  });

  it('returns 428 without If-Match', async () => {
    const p = await createProject('Cas3');
    const t = (await createTask(p.id, 'x')).json<{ id: string }>();
    const res = await ctx.app.inject({
      method: 'PATCH',
      url: `/orgs/${orgId}/tasks/${t.id}`,
      headers,
      payload: { title: 'y' },
    });
    expect(res.statusCode).toBe(428);
  });

  it('filters by status', async () => {
    const p = await createProject('Filter');
    await createTask(p.id, 'a');
    const b = (await createTask(p.id, 'b')).json<{ id: string }>();
    await ctx.app.inject({
      method: 'PATCH',
      url: `/orgs/${orgId}/tasks/${b.id}`,
      headers: { ...headers, 'if-match': '"1"' },
      payload: { status: 'done' },
    });
    const res = await ctx.app.inject({
      url: `/orgs/${orgId}/projects/${p.id}/tasks?status=done`,
    });
    expect(res.json().items.map((t: { id: string }) => t.id)).toEqual([b.id]);
  });

  it('rejects an assignee from outside the org (422)', async () => {
    const p = await createProject('Assign');
    const res = await ctx.app.inject({
      method: 'POST',
      url: `/orgs/${orgId}/projects/${p.id}/tasks`,
      headers,
      payload: { title: 'x', assigneeId: '00000000-0000-7000-8000-000000000000' },
    });
    expect(res.statusCode).toBe(422);
  });

  it('adds and lists comments in order', async () => {
    const p = await createProject('Comments');
    const t = (await createTask(p.id, 'Talk')).json<{ id: string }>();
    for (const body of ['one', 'two']) {
      const r = await ctx.app.inject({
        method: 'POST',
        url: `/orgs/${orgId}/tasks/${t.id}/comments`,
        headers,
        payload: { body },
      });
      expect(r.statusCode).toBe(201);
    }
    const res = await ctx.app.inject({ url: `/orgs/${orgId}/tasks/${t.id}/comments` });
    expect(res.json().items.map((c: { body: string }) => c.body)).toEqual(['one', 'two']);
  });
});

describe('openapi', () => {
  it('serves an OpenAPI 3 document built from zod', async () => {
    const res = await ctx.app.inject({ url: '/docs/json' });
    expect(res.statusCode).toBe(200);
    const doc = res.json();
    expect(doc.openapi).toMatch(/^3\./);
    expect(Object.keys(doc.paths)).toContain('/orgs/{orgId}/projects/{projectId}/tasks');
  });
});
