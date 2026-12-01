import { z } from 'zod';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { CreateProjectSchema, PageQuerySchema, ProjectSchema, pageOf } from '@taskflow/contracts';
import { requireActor } from '../../plugins/actor.ts';
import type { ProjectService } from './service.ts';

const OrgParams = z.object({ orgId: z.uuid() });

export const projectRoutes: FastifyPluginAsyncZod<{ projects: ProjectService }> = async (
  app,
  { projects },
) => {
  app.get(
    '/orgs/:orgId/projects',
    {
      schema: {
        tags: ['projects'],
        params: OrgParams,
        querystring: PageQuerySchema,
        response: { 200: pageOf(ProjectSchema) },
      },
    },
    async (req) => projects.list(req.params.orgId, req.query),
  );

  app.post(
    '/orgs/:orgId/projects',
    {
      schema: {
        tags: ['projects'],
        params: OrgParams,
        body: CreateProjectSchema,
        response: { 201: ProjectSchema },
      },
    },
    async (req, reply) => {
      requireActor(req);
      const project = await projects.create(req.params.orgId, req.body);
      return reply
        .code(201)
        .header('location', `/orgs/${project.orgId}/projects/${project.id}`)
        .send(project);
    },
  );

  app.get(
    '/orgs/:orgId/projects/:projectId',
    {
      schema: {
        tags: ['projects'],
        params: OrgParams.extend({ projectId: z.uuid() }),
        response: { 200: ProjectSchema },
      },
    },
    async (req) => projects.get(req.params.orgId, req.params.projectId),
  );
};
