import { z } from 'zod';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { AddMemberSchema, CreateOrgSchema, MemberSchema, OrgSchema } from '@taskflow/contracts';
import { requireUser } from '../../plugins/session.ts';
import type { Access } from '../access.ts';
import type { OrgService } from './service.ts';

const OrgParams = z.object({ orgId: z.uuid() });

export const orgRoutes: FastifyPluginAsyncZod<{ orgs: OrgService; access: Access }> = async (
  app,
  { orgs, access },
) => {
  app.post(
    '/orgs',
    { schema: { tags: ['orgs'], body: CreateOrgSchema, response: { 201: OrgSchema } } },
    async (req, reply) => {
      const user = requireUser(req);
      return reply.code(201).send(await orgs.create(user.id, req.body.name));
    },
  );

  app.get(
    '/orgs/:orgId/members',
    { schema: { tags: ['orgs'], params: OrgParams, response: { 200: z.array(MemberSchema) } } },
    async (req) => {
      await access.require(req, req.params.orgId, 'member:read');
      return orgs.listMembers(req.params.orgId);
    },
  );

  app.post(
    '/orgs/:orgId/members',
    {
      schema: {
        tags: ['orgs'],
        params: OrgParams,
        body: AddMemberSchema,
        response: { 201: MemberSchema },
      },
    },
    async (req, reply) => {
      const ctx = await access.require(req, req.params.orgId, 'member:add');
      const member = await orgs.addMember({
        orgId: ctx.orgId,
        actorRole: ctx.role,
        email: req.body.email,
        role: req.body.role,
      });
      return reply.code(201).send(member);
    },
  );
};
