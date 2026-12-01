import { sql } from 'drizzle-orm';
import type { Db, Tx } from './client.ts';

// Run fn in a transaction that PostgreSQL row-level security scopes to one org.
// 1. set_config(..., true) sets app.org_id for this transaction only.
// 2. SET LOCAL ROLE drops superuser/owner rights, so the RLS policies apply.
// Both reset at COMMIT or ROLLBACK, so a pooled connection never keeps the tenant.
export function withTenant<T>(db: Db, orgId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.org_id', ${orgId}, true)`);
    await tx.execute(sql`set local role taskflow_app`);
    return fn(tx);
  });
}
