import { readdir } from 'node:fs/promises';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { as, createTestApp, signup, type TestContext, type TestUser } from './helpers.ts';

let ctx: TestContext;
let u: TestUser;
let taskId: string;

// Build a multipart/form-data body by hand, so the test shows what the browser sends.
function multipart(filename: string, content: string | Buffer, type = 'text/plain') {
  const boundary = '----taskflow-test-boundary';
  const body = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\n` +
        `Content-Type: ${type}\r\n\r\n`,
    ),
    Buffer.isBuffer(content) ? content : Buffer.from(content),
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  return { body, contentType: `multipart/form-data; boundary=${boundary}` };
}

beforeAll(async () => {
  ctx = await createTestApp({ MAX_UPLOAD_BYTES: '1024' });
  u = await signup(ctx, 'files@example.com');
  const p = await as(
    ctx,
    u,
  )({
    method: 'POST',
    url: `/orgs/${u.orgId}/projects`,
    payload: { name: 'P' },
  });
  const t = await as(
    ctx,
    u,
  )({
    method: 'POST',
    url: `/orgs/${u.orgId}/projects/${p.json().id}/tasks`,
    payload: { title: 'T' },
  });
  taskId = t.json().id;
});
afterAll(() => ctx.close());

const upload = (filename: string, content: string | Buffer) => {
  const m = multipart(filename, content);
  return as(
    ctx,
    u,
  )({
    method: 'POST',
    url: `/orgs/${u.orgId}/tasks/${taskId}/attachments`,
    headers: { 'content-type': m.contentType },
    payload: m.body,
  });
};

describe('attachments', () => {
  it('streams an upload to storage and returns a pending attachment', async () => {
    const res = await upload('../../notes.txt', 'hello file');
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ filename: 'notes.txt', sizeBytes: 10, status: 'pending' });
  });

  it('downloads through a signed URL with attachment disposition', async () => {
    const list = await as(ctx, u)({ url: `/orgs/${u.orgId}/tasks/${taskId}/attachments` });
    const id = list.json()[0].id;
    const signed = await as(ctx, u)({ url: `/orgs/${u.orgId}/attachments/${id}/download-url` });
    const { url } = signed.json();
    // No cookie: the signature is the permission.
    const file = await ctx.app.inject({ url });
    expect(file.statusCode).toBe(200);
    expect(file.body).toBe('hello file');
    expect(file.headers['content-disposition']).toMatch(/^attachment; filename="notes.txt"/);

    const tampered = url.replace(/sig=./, 'sig=A');
    expect((await ctx.app.inject({ url: tampered })).statusCode).toBe(403);
    const expired = url.replace(/exp=\d+/, 'exp=1000');
    expect((await ctx.app.inject({ url: expired })).statusCode).toBe(403);
  });

  it('rejects a file over the limit with 413 and leaves no file behind', async () => {
    const before = await countStoredFiles();
    const res = await upload('big.bin', Buffer.alloc(5000, 1));
    expect(res.statusCode).toBe(413);
    expect(await countStoredFiles()).toBe(before);
  });
});

async function countStoredFiles(): Promise<number> {
  const entries = await readdir(ctx.filesDir, { recursive: true, withFileTypes: true });
  return entries.filter((e) => e.isFile()).length;
}
