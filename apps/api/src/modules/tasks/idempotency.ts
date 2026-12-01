import { createHash } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import type { Tx } from '../../db/client.ts';
import { idempotencyKeys } from '../../db/schema.ts';
import { unprocessable } from '../../lib/errors.ts';

export function hashRequest(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

// Call inside the same transaction as the real work.
// - First call with a key: inserts a row and returns undefined ("go ahead").
// - Retry with the same key and body: returns the stored response.
// - Same key, different body: 422, because the client has a bug.
// On real PostgreSQL a concurrent duplicate blocks on the primary key
// until the first transaction commits, then it sees the stored response.
export async function claimIdempotencyKey<T>(
  tx: Tx,
  orgId: string,
  key: string,
  requestHash: string,
): Promise<T | undefined> {
  const inserted = await tx
    .insert(idempotencyKeys)
    .values({ orgId, key, requestHash })
    .onConflictDoNothing()
    .returning({ key: idempotencyKeys.key });
  if (inserted.length > 0) return undefined;

  const [existing] = await tx
    .select()
    .from(idempotencyKeys)
    .where(and(eq(idempotencyKeys.orgId, orgId), eq(idempotencyKeys.key, key)));
  if (!existing || existing.requestHash !== requestHash) {
    throw unprocessable('This Idempotency-Key was used with a different request body.');
  }
  return existing.response as T;
}

export async function storeIdempotentResponse(
  tx: Tx,
  orgId: string,
  key: string,
  statusCode: number,
  response: unknown,
): Promise<void> {
  await tx
    .update(idempotencyKeys)
    .set({ statusCode, response })
    .where(and(eq(idempotencyKeys.orgId, orgId), eq(idempotencyKeys.key, key)));
}
