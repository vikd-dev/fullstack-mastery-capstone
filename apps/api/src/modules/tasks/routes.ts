import { z } from 'zod';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import {
  CommentSchema,
  CreateCommentSchema,
  CreateTaskSchema,
  PageQuerySchema,
  TaskListQuerySchema,
  TaskSchema,
  UpdateTaskSchema,
  etagOf,
  pageOf,
} from '@taskflow/contracts';
import { parseIfMatch } from '../../lib/http.ts';
import type { Access } from '../access.ts';
import type { TaskService } from './service.ts';

const OrgParams = z.object({ orgId: z.uuid() });
const TaskParams = OrgParams.extend({ taskId: z.uuid() });

export const taskRoutes: FastifyPluginAsyncZod<{ tasks: TaskService; access: Access }> = async (
  app,
  { tasks, access },
) => {
  app.get(
    '/orgs/:orgId/projects/:projectId/tasks',
    {
      schema: {
        tags: ['tasks'],
        params: OrgParams.extend({ projectId: z.uuid() }),
        querystring: PageQuerySchema.extend(TaskListQuerySchema.shape),
        response: { 200: pageOf(TaskSchema) },
      },
    },
    async (req) => {
      await access.require(req, req.params.orgId, 'task:read');
      return tasks.list(req.params.orgId, req.params.projectId, req.query);
    },
  );

  app.post(
    '/orgs/:orgId/projects/:projectId/tasks',
    {
      schema: {
        tags: ['tasks'],
        params: OrgParams.extend({ projectId: z.uuid() }),
        // looseObject: keep all other headers; only check the one we use.
        headers: z.looseObject({ 'idempotency-key': z.string().min(8).max(100).optional() }),
        body: CreateTaskSchema,
        response: { 201: TaskSchema },
      },
    },
    async (req, reply) => {
      const { userId: actorId } = await access.require(req, req.params.orgId, 'task:create');
      const { task, replayed } = await tasks.create({
        orgId: req.params.orgId,
        projectId: req.params.projectId,
        actorId,
        input: req.body,
        idempotencyKey: req.headers['idempotency-key'],
      });
      if (replayed) reply.header('idempotent-replayed', 'true');
      return reply
        .code(201)
        .header('location', `/orgs/${task.orgId}/tasks/${task.id}`)
        .header('etag', etagOf(task.version))
        .send(task);
    },
  );

  app.get(
    '/orgs/:orgId/tasks/:taskId',
    { schema: { tags: ['tasks'], params: TaskParams, response: { 200: TaskSchema } } },
    async (req, reply) => {
      await access.require(req, req.params.orgId, 'task:read');
      const task = await tasks.get(req.params.orgId, req.params.taskId);
      return reply.header('etag', etagOf(task.version)).send(task);
    },
  );

  app.patch(
    '/orgs/:orgId/tasks/:taskId',
    {
      schema: {
        tags: ['tasks'],
        params: TaskParams,
        headers: z.looseObject({ 'if-match': z.string().optional() }),
        body: UpdateTaskSchema,
        response: { 200: TaskSchema },
      },
    },
    async (req, reply) => {
      const { userId: actorId } = await access.require(req, req.params.orgId, 'task:update');
      const task = await tasks.update({
        orgId: req.params.orgId,
        id: req.params.taskId,
        actorId,
        expectedVersion: parseIfMatch(req.headers['if-match']),
        patch: req.body,
      });
      return reply.header('etag', etagOf(task.version)).send(task);
    },
  );

  app.delete(
    '/orgs/:orgId/tasks/:taskId',
    { schema: { tags: ['tasks'], params: TaskParams } },
    async (req, reply) => {
      const ctx = await access.require(req, req.params.orgId, 'task:delete');
      await tasks.remove(req.params.orgId, req.params.taskId, ctx.userId);
      return reply.code(204).send();
    },
  );

  app.get(
    '/orgs/:orgId/tasks/:taskId/comments',
    {
      schema: {
        tags: ['comments'],
        params: TaskParams,
        querystring: PageQuerySchema,
        response: { 200: pageOf(CommentSchema) },
      },
    },
    async (req) => {
      await access.require(req, req.params.orgId, 'task:read');
      return tasks.listComments(req.params.orgId, req.params.taskId, req.query);
    },
  );

  app.post(
    '/orgs/:orgId/tasks/:taskId/comments',
    {
      schema: {
        tags: ['comments'],
        params: TaskParams,
        body: CreateCommentSchema,
        response: { 201: CommentSchema },
      },
    },
    async (req, reply) => {
      const { userId: actorId } = await access.require(req, req.params.orgId, 'comment:create');
      const comment = await tasks.addComment({
        orgId: req.params.orgId,
        taskId: req.params.taskId,
        actorId,
        input: req.body,
      });
      return reply.code(201).send(comment);
    },
  );
};
