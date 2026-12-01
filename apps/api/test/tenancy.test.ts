import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { tasks } from '../src/db/schema.ts';
import { withTenant } from '../src/db/tenant.ts';
import { uuidv7 } from '../src/lib/ids.ts';
import { as, createTestApp, signup, type TestContext, type TestUser } from './helpers.ts';

let ctx: TestContext;
let alice: TestUser;
let bob: TestUser;
let aliceProjectId: string;
let aliceTaskId: string;

beforeAll(async () => {
  ctx = await createTestApp();
  alice = await signup(ctx, 'alice@example.com');
  bob = await signup(ctx, 'bob@example.com');
  const p = await as(
    ctx,
    alice,
  )({
    method: 'POST',
    url: `/orgs/${alice.orgId}/projects`,
    payload: { name: 'Alice secret project' },
  });
  aliceProjectId = p.json().id;
  const t = await as(
    ctx,
    alice,
  )({
    method: 'POST',
    url: `/orgs/${alice.orgId}/projects/${aliceProjectId}/tasks`,
    payload: { title: 'Alice secret task' },
  });
  aliceTaskId = t.json().id;
});
afterAll(() => ctx.close());

describe('tenant isolation over HTTP', () => {
  it("Bob cannot list Alice's projects (404, not 403: we do not confirm the org exists)", async () => {
    const res = await as(ctx, bob)({ url: `/orgs/${alice.orgId}/projects` });
    expect(res.statusCode).toBe(404);
  });

  it("Bob cannot read Alice's task through Alice's org URL", async () => {
    const res = await as(ctx, bob)({ url: `/orgs/${alice.orgId}/tasks/${aliceTaskId}` });
    expect(res.statusCode).toBe(404);
  });

  it("Bob cannot read Alice's task through HIS OWN org URL (id guessing)", async () => {
    const res = await as(ctx, bob)({ url: `/orgs/${bob.orgId}/tasks/${aliceTaskId}` });
    expect(res.statusCode).toBe(404);
  });

  it("Bob cannot create a task in Alice's project through his own org", async () => {
    const res = await as(
      ctx,
      bob,
    )({
      method: 'POST',
      url: `/orgs/${bob.orgId}/projects/${aliceProjectId}/tasks`,
      payload: { title: 'sneaky' },
    });
    expect(res.statusCode).toBe(404);
  });

  it("Bob cannot patch Alice's task", async () => {
    const res = await as(
      ctx,
      bob,
    )({
      method: 'PATCH',
      url: `/orgs/${bob.orgId}/tasks/${aliceTaskId}`,
      headers: { 'if-match': '"1"' },
      payload: { title: 'pwned' },
    });
    expect(res.statusCode).toBe(404);
  });

  it('anonymous requests get 401', async () => {
    const res = await ctx.app.inject({ url: `/orgs/${alice.orgId}/projects` });
    expect(res.statusCode).toBe(401);
  });
});

describe('row-level security in PostgreSQL', () => {
  it('a query WITHOUT a where clause still returns only the current tenant rows', async () => {
    const rows = await withTenant(ctx.database.db, bob.orgId, (tx) => tx.select().from(tasks));
    expect(rows).toHaveLength(0);
    const own = await withTenant(ctx.database.db, alice.orgId, (tx) => tx.select().from(tasks));
    expect(own.map((t) => t.id)).toEqual([aliceTaskId]);
  });

  it("an INSERT with another tenant's org_id is rejected by the policy", async () => {
    const err = await withTenant(ctx.database.db, bob.orgId, (tx) =>
      tx.insert(tasks).values({
        id: uuidv7(),
        orgId: alice.orgId,
        projectId: aliceProjectId,
        title: 'cross-tenant write',
      }),
    ).catch((e: unknown) => e);
    // Drizzle wraps the driver error; the PostgreSQL message is in "cause".
    expect(String((err as Error).cause)).toMatch(/row-level security/);
  });

  it('the tenant setting does not leak after the transaction', async () => {
    await withTenant(ctx.database.db, alice.orgId, async () => undefined);
    const r = await ctx.database.db.execute(
      sql`select current_setting('app.org_id', true) as v, current_user as u`,
    );
    const row = (r as unknown as { rows: { v: string | null; u: string }[] }).rows[0]!;
    expect(row.v ?? '').toBe('');
    expect(row.u).not.toBe('taskflow_app');
  });
});
