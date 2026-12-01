import { z } from 'zod';
import { IdSchema } from './common.ts';

export const TASK_STATUSES = ['todo', 'in_progress', 'done'] as const;
export const TaskStatusSchema = z.enum(TASK_STATUSES);
export type TaskStatus = z.infer<typeof TaskStatusSchema>;

export const TASK_PRIORITIES = ['low', 'medium', 'high', 'urgent'] as const;
export const TaskPrioritySchema = z.enum(TASK_PRIORITIES);
export type TaskPriority = z.infer<typeof TaskPrioritySchema>;

export const TaskSchema = z.object({
  id: IdSchema,
  orgId: IdSchema,
  projectId: IdSchema,
  title: z.string(),
  description: z.string(),
  status: TaskStatusSchema,
  priority: TaskPrioritySchema,
  assigneeId: IdSchema.nullable(),
  dueDate: z.iso.date().nullable(),
  // Optimistic concurrency: every update increments version. ETag = "<version>".
  version: z.number().int().positive(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type Task = z.infer<typeof TaskSchema>;

export const CreateTaskSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(200),
  description: z.string().max(10_000).default(''),
  status: TaskStatusSchema.default('todo'),
  priority: TaskPrioritySchema.default('medium'),
  assigneeId: IdSchema.nullable().default(null),
  dueDate: z.iso.date().nullable().default(null),
});
export type CreateTaskInput = z.input<typeof CreateTaskSchema>;

// PATCH: every field is optional, but at least one must be present.
export const UpdateTaskSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    description: z.string().max(10_000),
    status: TaskStatusSchema,
    priority: TaskPrioritySchema,
    assigneeId: IdSchema.nullable(),
    dueDate: z.iso.date().nullable(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'Send at least one field' });
export type UpdateTaskInput = z.infer<typeof UpdateTaskSchema>;

export const TaskListQuerySchema = z.object({
  status: TaskStatusSchema.optional(),
  assigneeId: IdSchema.optional(),
});

export const CommentSchema = z.object({
  id: IdSchema,
  taskId: IdSchema,
  authorId: IdSchema,
  body: z.string(),
  createdAt: z.iso.datetime(),
});
export type Comment = z.infer<typeof CommentSchema>;

export const CreateCommentSchema = z.object({
  body: z.string().trim().min(1, 'Comment is empty').max(5000),
});
export type CreateCommentInput = z.input<typeof CreateCommentSchema>;

export function etagOf(version: number): string {
  return `"${version}"`;
}
