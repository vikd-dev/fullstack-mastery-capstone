import { and, desc, eq, lt } from 'drizzle-orm';
import type { Project } from '@taskflow/contracts';
import type { DbOrTx } from '../../db/client.ts';
import { projects } from '../../db/schema.ts';

type Row = typeof projects.$inferSelect;

export function toProject(r: Row): Project {
  return {
    id: r.id,
    orgId: r.orgId,
    name: r.name,
    description: r.description,
    createdAt: r.createdAt.toISOString(),
  };
}

// Repositories hold SQL only. They take "db or tx", so a service can run
// several repository calls inside one transaction.
// Every query filters by orgId: a repository can never read another tenant's rows.
export const projectRepo = {
  async insert(db: DbOrTx, row: typeof projects.$inferInsert): Promise<Project> {
    const [r] = await db.insert(projects).values(row).returning();
    return toProject(r!);
  },

  async findById(db: DbOrTx, orgId: string, id: string): Promise<Project | undefined> {
    const [r] = await db
      .select()
      .from(projects)
      .where(and(eq(projects.orgId, orgId), eq(projects.id, id)));
    return r && toProject(r);
  },

  async list(db: DbOrTx, orgId: string, opts: { afterId?: string; limit: number }) {
    const rows = await db
      .select()
      .from(projects)
      .where(
        and(eq(projects.orgId, orgId), opts.afterId ? lt(projects.id, opts.afterId) : undefined),
      )
      .orderBy(desc(projects.id))
      .limit(opts.limit + 1);
    return rows.map(toProject);
  },
};
