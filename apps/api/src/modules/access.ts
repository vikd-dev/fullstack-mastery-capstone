import { and, eq } from 'drizzle-orm';
import type { FastifyRequest } from 'fastify';
import { can, type Action, type Role } from '@taskflow/contracts';
import type { Db } from '../db/client.ts';
import { memberships } from '../db/schema.ts';
import { forbidden, notFound } from '../lib/errors.ts';
import { requireUser } from '../plugins/session.ts';

export interface AccessContext {
  userId: string;
  orgId: string;
  role: Role;
}

// The single entry point for authorization in route handlers:
//   const ctx = await access.require(req, orgId, 'task:update');
// 401 if not logged in, 404 if not a member (we do not confirm the org exists), 403 if the role is too low.
export function createAccess(db: Db) {
  return {
    async require(req: FastifyRequest, orgId: string, action: Action): Promise<AccessContext> {
      const user = requireUser(req);
      const [m] = await db
        .select({ role: memberships.role })
        .from(memberships)
        .where(and(eq(memberships.orgId, orgId), eq(memberships.userId, user.id)));
      if (!m) throw notFound('Organization not found.');
      if (!can(m.role, action)) throw forbidden(`Your role (${m.role}) cannot do ${action}.`);
      return { userId: user.id, orgId, role: m.role };
    },
  };
}
export type Access = ReturnType<typeof createAccess>;
