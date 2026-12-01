import { z } from 'zod';
import { IdSchema } from './common.ts';
import { CommentSchema, TaskSchema } from './tasks.ts';

export const AttachmentSchema = z.object({
  id: IdSchema,
  taskId: IdSchema,
  filename: z.string(),
  contentType: z.string(),
  sizeBytes: z.number().int().nonnegative(),
  sha256: z.string().nullable(),
  status: z.enum(['pending', 'ready', 'failed']),
  createdAt: z.iso.datetime(),
});
export type Attachment = z.infer<typeof AttachmentSchema>;

export const SignedUrlSchema = z.object({ url: z.string(), expiresAt: z.iso.datetime() });

export const ActivitySchema = z.object({
  id: IdSchema,
  actorId: IdSchema.nullable(),
  projectId: IdSchema.nullable(),
  taskId: IdSchema.nullable(),
  type: z.string(),
  summary: z.string(),
  createdAt: z.iso.datetime(),
});
export type Activity = z.infer<typeof ActivitySchema>;

// Domain events. The API writes them to the outbox; the worker relays them to
// BullMQ (for jobs) and Redis pub/sub (for live updates); the browser receives them over SSE.
const base = {
  id: IdSchema,
  orgId: IdSchema,
  actorId: IdSchema.nullable(),
  occurredAt: z.iso.datetime(),
};

export const DomainEventSchema = z.discriminatedUnion('type', [
  z.object({ ...base, type: z.literal('task.created'), data: z.object({ task: TaskSchema }) }),
  z.object({
    ...base,
    type: z.literal('task.updated'),
    data: z.object({
      task: TaskSchema,
      changed: z.array(z.string()),
      previousAssigneeId: IdSchema.nullable(),
    }),
  }),
  z.object({
    ...base,
    type: z.literal('task.deleted'),
    data: z.object({ taskId: IdSchema, projectId: IdSchema }),
  }),
  z.object({
    ...base,
    type: z.literal('comment.created'),
    data: z.object({ comment: CommentSchema, projectId: IdSchema, taskTitle: z.string() }),
  }),
  z.object({
    ...base,
    type: z.literal('attachment.uploaded'),
    data: z.object({ attachment: AttachmentSchema, storageKey: z.string() }),
  }),
  z.object({
    ...base,
    type: z.literal('attachment.ready'),
    data: z.object({ attachment: AttachmentSchema }),
  }),
]);
export type DomainEvent = z.infer<typeof DomainEventSchema>;
export type DomainEventType = DomainEvent['type'];

// One Redis pub/sub channel per org. Every API instance subscribes with a pattern.
export const ORG_CHANNEL_PREFIX = 'taskflow:org:';
export const channelForOrg = (orgId: string): string => `${ORG_CHANNEL_PREFIX}${orgId}`;
