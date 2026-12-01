import { and, desc, eq, lt, sql } from 'drizzle-orm';
import type { Comment, Task, TaskStatus, UpdateTaskInput } from '@taskflow/contracts';
import type { DbOrTx } from '../../db/client.ts';
import { comments, tasks } from '../../db/schema.ts';

type Row = typeof tasks.$inferSelect;

export function toTask(r: Row): Task {
  return {
    id: r.id,
    orgId: r.orgId,
    projectId: r.projectId,
    title: r.title,
    description: r.description,
    status: r.status,
    priority: r.priority,
    assigneeId: r.assigneeId,
    dueDate: r.dueDate,
    version: r.version,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

export const taskRepo = {
  async insert(db: DbOrTx, row: typeof tasks.$inferInsert): Promise<Task> {
    const [r] = await db.insert(tasks).values(row).returning();
    return toTask(r!);
  },

  async findById(db: DbOrTx, orgId: string, id: string): Promise<Task | undefined> {
    const [r] = await db
      .select()
      .from(tasks)
      .where(and(eq(tasks.orgId, orgId), eq(tasks.id, id)));
    return r && toTask(r);
  },

  async list(
    db: DbOrTx,
    orgId: string,
    projectId: string,
    opts: { afterId?: string; limit: number; status?: TaskStatus; assigneeId?: string },
  ): Promise<Task[]> {
    const rows = await db
      .select()
      .from(tasks)
      .where(
        and(
          eq(tasks.orgId, orgId),
          eq(tasks.projectId, projectId),
          opts.status ? eq(tasks.status, opts.status) : undefined,
          opts.assigneeId ? eq(tasks.assigneeId, opts.assigneeId) : undefined,
          opts.afterId ? lt(tasks.id, opts.afterId) : undefined,
        ),
      )
      .orderBy(desc(tasks.id))
      .limit(opts.limit + 1);
    return rows.map(toTask);
  },

  // Compare-and-set: the UPDATE only matches if nobody changed the row since the client read it.
  // Zero rows back means "wrong version" or "no such task"; the service tells them apart.
  async updateIfVersion(
    db: DbOrTx,
    orgId: string,
    id: string,
    expectedVersion: number,
    patch: UpdateTaskInput,
  ): Promise<Task | undefined> {
    const [r] = await db
      .update(tasks)
      .set({ ...patch, version: sql`${tasks.version} + 1`, updatedAt: sql`now()` })
      .where(and(eq(tasks.orgId, orgId), eq(tasks.id, id), eq(tasks.version, expectedVersion)))
      .returning();
    return r && toTask(r);
  },

  async delete(db: DbOrTx, orgId: string, id: string): Promise<boolean> {
    const rows = await db
      .delete(tasks)
      .where(and(eq(tasks.orgId, orgId), eq(tasks.id, id)))
      .returning({ id: tasks.id });
    return rows.length > 0;
  },
};

type CommentRow = typeof comments.$inferSelect;

export function toComment(r: CommentRow): Comment {
  return {
    id: r.id,
    taskId: r.taskId,
    authorId: r.authorId,
    body: r.body,
    createdAt: r.createdAt.toISOString(),
  };
}

export const commentRepo = {
  async insert(db: DbOrTx, row: typeof comments.$inferInsert): Promise<Comment> {
    const [r] = await db.insert(comments).values(row).returning();
    return toComment(r!);
  },

  async list(db: DbOrTx, orgId: string, taskId: string, opts: { afterId?: string; limit: number }) {
    // Comments read oldest first, so the cursor moves forward (id > cursor).
    const rows = await db
      .select()
      .from(comments)
      .where(
        and(
          eq(comments.orgId, orgId),
          eq(comments.taskId, taskId),
          opts.afterId ? sql`${comments.id} > ${opts.afterId}` : undefined,
        ),
      )
      .orderBy(comments.id)
      .limit(opts.limit + 1);
    return rows.map(toComment);
  },
};
