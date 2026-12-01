import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  addMember,
  as,
  createTestApp,
  signup,
  type TestContext,
  type TestUser,
} from './helpers.ts';

let ctx: TestContext;
let owner: TestUser;
let admin: TestUser;
let member: TestUser;
let viewer: TestUser;
let projectId: string;
let orgId: string;

beforeAll(async () => {
  ctx = await createTestApp();
  owner = await signup(ctx, 'o@example.com');
  admin = await signup(ctx, 'a@example.com');
  member = await signup(ctx, 'm@example.com');
  viewer = await signup(ctx, 'v@example.com');
  orgId = owner.orgId;
  await addMember(ctx, orgId, admin.userId, 'admin');
  await addMember(ctx, orgId, member.userId, 'member');
  await addMember(ctx, orgId, viewer.userId, 'viewer');
  const p = await as(
    ctx,
    owner,
  )({
    method: 'POST',
    url: `/orgs/${orgId}/projects`,
    payload: { name: 'Shared' },
  });
  projectId = p.json().id;
});
afterAll(() => ctx.close());

const createTask = (u: TestUser) =>
  as(
    ctx,
    u,
  )({
    method: 'POST',
    url: `/orgs/${orgId}/projects/${projectId}/tasks`,
    payload: { title: 'x' },
  });

describe('role rules', () => {
  it('viewer can read but cannot create tasks', async () => {
    expect((await as(ctx, viewer)({ url: `/orgs/${orgId}/projects` })).statusCode).toBe(200);
    expect((await createTask(viewer)).statusCode).toBe(403);
  });

  it('member can create tasks but not projects', async () => {
    expect((await createTask(member)).statusCode).toBe(201);
    const res = await as(
      ctx,
      member,
    )({
      method: 'POST',
      url: `/orgs/${orgId}/projects`,
      payload: { name: 'no' },
    });
    expect(res.statusCode).toBe(403);
  });

  it('member cannot delete a task; admin can', async () => {
    const t = (await createTask(member)).json<{ id: string }>();
    const del = (u: TestUser) =>
      as(ctx, u)({ method: 'DELETE', url: `/orgs/${orgId}/tasks/${t.id}` });
    expect((await del(member)).statusCode).toBe(403);
    expect((await del(admin)).statusCode).toBe(204);
  });

  it('member can assign a task to another member', async () => {
    const res = await as(
      ctx,
      member,
    )({
      method: 'POST',
      url: `/orgs/${orgId}/projects/${projectId}/tasks`,
      payload: { title: 'for viewer', assigneeId: viewer.userId },
    });
    expect(res.statusCode).toBe(201);
  });

  it('admin can add a member but cannot create an admin; owner can', async () => {
    await signup(ctx, 'new1@example.com');
    await signup(ctx, 'new2@example.com');
    const add = (u: TestUser, email: string, role: string) =>
      as(ctx, u)({ method: 'POST', url: `/orgs/${orgId}/members`, payload: { email, role } });
    expect((await add(admin, 'new1@example.com', 'member')).statusCode).toBe(201);
    expect((await add(admin, 'new2@example.com', 'admin')).statusCode).toBe(403);
    expect((await add(owner, 'new2@example.com', 'admin')).statusCode).toBe(201);
    expect((await add(member, 'v@example.com', 'viewer')).statusCode).toBe(403);
  });

  it('every member can list members', async () => {
    const res = await as(ctx, viewer)({ url: `/orgs/${orgId}/members` });
    expect(res.statusCode).toBe(200);
    expect(res.json().length).toBeGreaterThanOrEqual(4);
  });
});
