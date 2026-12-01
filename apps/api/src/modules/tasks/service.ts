import { and, eq } from 'drizzle-orm';
import type {
  Comment,
  CreateCommentSchema,
  CreateTaskSchema,
  PageQuery,
  Task,
  TaskStatus,
  UpdateTaskInput,
} from '@taskflow/contracts';
import type { z } from 'zod';
import type { Db, DbOrTx } from '../../db/client.ts';
import { memberships } from '../../db/schema.ts';
import { decodeCursor, toPage } from '../../lib/cursor.ts';
import { notFound, preconditionFailed, unprocessable } from '../../lib/errors.ts';
import { uuidv7 } from '../../lib/ids.ts';
import { withTenant } from '../../db/tenant.ts';
import { projectRepo } from '../projects/repository.ts';
import { claimIdempotencyKey, hashRequest, storeIdempotentResponse } from './idempotency.ts';
import { commentRepo, taskRepo } from './repository.ts';

type CreateTask = z.output<typeof CreateTaskSchema>;

async function assertAssigneeIsMember(db: DbOrTx, orgId: string, userId: string | null) {
  if (!userId) return;
  const [m] = await db
    .select({ userId: memberships.userId })
    .from(memberships)
    .where(and(eq(memberships.orgId, orgId), eq(memberships.userId, userId)));
  if (!m) throw unprocessable('The assignee is not a member of this organization.');
}

export function createTaskService(db: Db) {
  return {
    async create(args: {
      orgId: string;
      projectId: string;
      actorId: string;
      input: CreateTask;
      idempotencyKey?: string | undefined;
    }): Promise<{ task: Task; replayed: boolean }> {
      const { orgId, projectId, input, idempotencyKey } = args;
      return withTenant(db, orgId, async (tx) => {
        if (idempotencyKey) {
          const previous = await claimIdempotencyKey<Task>(
            tx,
            orgId,
            idempotencyKey,
            hashRequest({ projectId, input }),
          );
          if (previous) return { task: previous, replayed: true };
        }
        const project = await projectRepo.findById(tx, orgId, projectId);
        if (!project) throw notFound('Project not found.');
        await assertAssigneeIsMember(tx, orgId, input.assigneeId);

        const task = await taskRepo.insert(tx, { id: uuidv7(), orgId, projectId, ...input });

        if (idempotencyKey) await storeIdempotentResponse(tx, orgId, idempotencyKey, 201, task);
        return { task, replayed: false };
      });
    },

    async get(orgId: string, id: string): Promise<Task> {
      const t = await withTenant(db, orgId, (tx) => taskRepo.findById(tx, orgId, id));
      if (!t) throw notFound('Task not found.');
      return t;
    },

    async list(
      orgId: string,
      projectId: string,
      q: PageQuery & { status?: TaskStatus | undefined; assigneeId?: string | undefined },
    ) {
      const afterId = decodeCursor(q.cursor);
      const rows = await withTenant(db, orgId, (tx) =>
        taskRepo.list(tx, orgId, projectId, {
          afterId,
          limit: q.limit,
          status: q.status,
          assigneeId: q.assigneeId,
        }),
      );
      return toPage(rows, q.limit);
    },

    async update(args: {
      orgId: string;
      id: string;
      actorId: string;
      expectedVersion: number;
      patch: UpdateTaskInput;
    }): Promise<Task> {
      const { orgId, id, expectedVersion, patch } = args;
      return withTenant(db, orgId, async (tx) => {
        if (patch.assigneeId !== undefined)
          await assertAssigneeIsMember(tx, orgId, patch.assigneeId);
        const updated = await taskRepo.updateIfVersion(tx, orgId, id, expectedVersion, patch);
        if (updated) return updated;
        const current = await taskRepo.findById(tx, orgId, id);
        if (!current) throw notFound('Task not found.');
        throw preconditionFailed(
          `The task changed. Your version is ${expectedVersion}, the current version is ${current.version}.`,
        );
      });
    },

    async remove(orgId: string, id: string): Promise<void> {
      const ok = await withTenant(db, orgId, (tx) => taskRepo.delete(tx, orgId, id));
      if (!ok) throw notFound('Task not found.');
    },

    async addComment(args: {
      orgId: string;
      taskId: string;
      actorId: string;
      input: z.output<typeof CreateCommentSchema>;
    }): Promise<Comment> {
      return withTenant(db, args.orgId, async (tx) => {
        const task = await taskRepo.findById(tx, args.orgId, args.taskId);
        if (!task) throw notFound('Task not found.');
        return commentRepo.insert(tx, {
          id: uuidv7(),
          orgId: args.orgId,
          taskId: args.taskId,
          authorId: args.actorId,
          body: args.input.body,
        });
      });
    },

    async listComments(orgId: string, taskId: string, q: PageQuery) {
      const afterId = decodeCursor(q.cursor);
      const rows = await withTenant(db, orgId, async (tx) => {
        const task = await taskRepo.findById(tx, orgId, taskId);
        if (!task) throw notFound('Task not found.');
        return commentRepo.list(tx, orgId, taskId, { afterId, limit: q.limit });
      });
      return toPage(rows, q.limit);
    },
  };
}
export type TaskService = ReturnType<typeof createTaskService>;
