import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import type { DomainEvent } from '@taskflow/contracts';
import { attachments, outbox, tasks, users, uuidv7, type Db } from '@taskflow/db';
import { eq } from '@taskflow/db/orm';
import { sendMail } from './mailbox.ts';

export interface JobDeps {
  db: Db;
  mailboxDir: string;
  filesDir: string;
}

export type JobResult =
  | { action: 'mail'; result: 'sent' | 'duplicate' }
  | { action: 'attachment'; sha256: string }
  | { action: 'skip'; reason: string };

async function emailOf(db: Db, userId: string): Promise<string | undefined> {
  const [u] = await db.select({ email: users.email }).from(users).where(eq(users.id, userId));
  return u?.email;
}

async function notify(deps: JobDeps, event: DomainEvent, userId: string, subject: string) {
  if (userId === event.actorId)
    return { action: 'skip', reason: 'actor is the recipient' } as const;
  const to = await emailOf(deps.db, userId);
  if (!to) return { action: 'skip', reason: 'recipient not found' } as const;
  const result = await sendMail(deps.mailboxDir, {
    id: `${event.id}-${userId}`,
    to,
    subject,
    text: `${subject}\n\nOpen TaskFlow to see the details.`,
  });
  return { action: 'mail', result } as const;
}

// Hash the stored file (streamed, constant memory) and mark the attachment ready.
// The update and the "attachment.ready" outbox row commit together.
async function processAttachment(
  deps: JobDeps,
  event: Extract<DomainEvent, { type: 'attachment.uploaded' }>,
): Promise<JobResult> {
  const hash = createHash('sha256');
  await pipeline(createReadStream(join(deps.filesDir, event.data.storageKey)), hash);
  const sha256 = hash.digest('hex');
  await deps.db.transaction(async (tx) => {
    const [row] = await tx
      .update(attachments)
      .set({ sha256, status: 'ready' })
      .where(eq(attachments.id, event.data.attachment.id))
      .returning();
    if (!row) return;
    const ready: DomainEvent = {
      id: uuidv7(),
      type: 'attachment.ready',
      orgId: event.orgId,
      actorId: null,
      occurredAt: new Date().toISOString(),
      data: { attachment: { ...event.data.attachment, sha256, status: 'ready' } },
    };
    await tx
      .insert(outbox)
      .values({ id: ready.id, orgId: ready.orgId, type: ready.type, payload: ready });
  });
  return { action: 'attachment', sha256 };
}

// One processor for the "events" queue. BullMQ passes the job name = event type.
export function createProcessor(deps: JobDeps) {
  return async function process(event: DomainEvent): Promise<JobResult> {
    switch (event.type) {
      case 'task.created': {
        const { task } = event.data;
        if (!task.assigneeId) return { action: 'skip', reason: 'no assignee' };
        return notify(deps, event, task.assigneeId, `You were assigned "${task.title}"`);
      }
      case 'task.updated': {
        const { task, changed } = event.data;
        if (!changed.includes('assigneeId') || !task.assigneeId) {
          return { action: 'skip', reason: 'assignee unchanged' };
        }
        return notify(deps, event, task.assigneeId, `You were assigned "${task.title}"`);
      }
      case 'comment.created': {
        const [t] = await deps.db
          .select({ assigneeId: tasks.assigneeId })
          .from(tasks)
          .where(eq(tasks.id, event.data.comment.taskId));
        if (!t?.assigneeId) return { action: 'skip', reason: 'task has no assignee' };
        return notify(deps, event, t.assigneeId, `New comment on "${event.data.taskTitle}"`);
      }
      case 'attachment.uploaded':
        return processAttachment(deps, event);
      default:
        return { action: 'skip', reason: `no job for ${event.type}` };
    }
  };
}
