import { z } from 'zod';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { ActivitySchema, PageQuerySchema, pageOf, type Activity } from '@taskflow/contracts';
import { activities, withTenant, type Db } from '@taskflow/db';
import { and, desc, eq, lt } from '@taskflow/db/orm';
import { decodeCursor, toPage } from '../../lib/cursor.ts';
import type { Access } from '../access.ts';

export const activityRoutes: FastifyPluginAsyncZod<{ db: Db; access: Access }> = async (
  app,
  { db, access },
) => {
  app.get(
    '/orgs/:orgId/activity',
    {
      schema: {
        tags: ['activity'],
        params: z.object({ orgId: z.uuid() }),
        querystring: PageQuerySchema,
        response: { 200: pageOf(ActivitySchema) },
      },
    },
    async (req) => {
      const { orgId } = req.params;
      await access.require(req, orgId, 'task:read');
      const afterId = decodeCursor(req.query.cursor);
      const rows = await withTenant(db, orgId, (tx) =>
        tx
          .select()
          .from(activities)
          .where(and(eq(activities.orgId, orgId), afterId ? lt(activities.id, afterId) : undefined))
          .orderBy(desc(activities.id))
          .limit(req.query.limit + 1),
      );
      const items: Activity[] = rows.map((r) => ({
        id: r.id,
        actorId: r.actorId,
        projectId: r.projectId,
        taskId: r.taskId,
        type: r.type,
        summary: r.summary,
        createdAt: r.createdAt.toISOString(),
      }));
      return toPage(items, req.query.limit);
    },
  );
};
