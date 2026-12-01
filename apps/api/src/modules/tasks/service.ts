import { and, eq } from '@taskflow/db/orm';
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
import type { Db, DbOrTx } from '@taskflow/db';
import { memberships, uuidv7, withTenant } from '@taskflow/db';
import { decodeCursor, toPage } from '../../lib/cursor.ts';
import { notFound, preconditionFailed, unprocessable } from '../../lib/errors.ts';
import { projectRepo } from '../projects/repository.ts';
import { recordEvent } from '../events/record.ts';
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

function describeChange(before: Task, after: Task, changed: string[]): string {
  if (changed.includes('status')) {
    return `moved "${after.title}" from ${before.status} to ${after.status}`;
  }
  return `updated ${changed.join(', ') || 'nothing'} on "${after.title}"`;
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
        await recordEvent(
          tx,
          { type: 'task.created', orgId, actorId: args.actorId, data: { task } },
          { summary: `created task "${task.title}"`, projectId, taskId: task.id },
        );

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
        const before = await taskRepo.findById(tx, orgId, id);
        if (!before) throw notFound('Task not found.');
        if (patch.assigneeId !== undefined)
          await assertAssigneeIsMember(tx, orgId, patch.assigneeId);
        // The compare-and-set UPDATE is still the real guard: another request can
        // commit between our read and our write.
        const task = await taskRepo.updateIfVersion(tx, orgId, id, expectedVersion, patch);
        if (!task) {
          const current = await taskRepo.findById(tx, orgId, id);
          throw preconditionFailed(
            `The task changed. Your version is ${expectedVersion}, the current version is ${current?.version ?? before.version}.`,
          );
        }
        const changed = (Object.keys(patch) as (keyof UpdateTaskInput)[]).filter(
          (k) => patch[k] !== before[k],
        );
        await recordEvent(
          tx,
          {
            type: 'task.updated',
            orgId,
            actorId: args.actorId,
            data: { task, changed, previousAssigneeId: before.assigneeId },
          },
          { summary: describeChange(before, task, changed), projectId: task.projectId, taskId: id },
        );
        return task;
      });
    },

    async remove(orgId: string, id: string, actorId: string): Promise<void> {
      await withTenant(db, orgId, async (tx) => {
        const task = await taskRepo.findById(tx, orgId, id);
        if (!task || !(await taskRepo.delete(tx, orgId, id))) throw notFound('Task not found.');
        await recordEvent(
          tx,
          { type: 'task.deleted', orgId, actorId, data: { taskId: id, projectId: task.projectId } },
          { summary: `deleted task "${task.title}"`, projectId: task.projectId, taskId: null },
        );
      });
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
        const comment = await commentRepo.insert(tx, {
          id: uuidv7(),
          orgId: args.orgId,
          taskId: args.taskId,
          authorId: args.actorId,
          body: args.input.body,
        });
        await recordEvent(
          tx,
          {
            type: 'comment.created',
            orgId: args.orgId,
            actorId: args.actorId,
            data: { comment, projectId: task.projectId, taskTitle: task.title },
          },
          { summary: `commented on "${task.title}"`, projectId: task.projectId, taskId: task.id },
        );
        return comment;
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
