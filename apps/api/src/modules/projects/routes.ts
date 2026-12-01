import { z } from 'zod';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { CreateProjectSchema, PageQuerySchema, ProjectSchema, pageOf } from '@taskflow/contracts';
import type { Access } from '../access.ts';
import type { ProjectService } from './service.ts';

const OrgParams = z.object({ orgId: z.uuid() });

export const projectRoutes: FastifyPluginAsyncZod<{
  projects: ProjectService;
  access: Access;
}> = async (app, { projects, access }) => {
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
    async (req) => {
      await access.require(req, req.params.orgId, 'project:read');
      return projects.list(req.params.orgId, req.query);
    },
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
      await access.require(req, req.params.orgId, 'project:create');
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
    async (req) => {
      await access.require(req, req.params.orgId, 'project:read');
      return projects.get(req.params.orgId, req.params.projectId);
    },
  );
};
