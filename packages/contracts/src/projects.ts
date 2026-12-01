import { z } from 'zod';
import { IdSchema } from './common.ts';

export const ProjectSchema = z.object({
  id: IdSchema,
  orgId: IdSchema,
  name: z.string(),
  description: z.string(),
  createdAt: z.iso.datetime(),
});
export type Project = z.infer<typeof ProjectSchema>;

export const CreateProjectSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(100),
  description: z.string().trim().max(2000).default(''),
});
export type CreateProjectInput = z.input<typeof CreateProjectSchema>;
