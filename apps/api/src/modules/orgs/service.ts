import { and, eq, sql } from 'drizzle-orm';
import type { Member, Org, Role } from '@taskflow/contracts';
import { canGrantRole } from '@taskflow/contracts';
import type { Db } from '../../db/client.ts';
import { memberships, orgs, users } from '../../db/schema.ts';
import { conflict, forbidden, notFound } from '../../lib/errors.ts';
import { uuidv7 } from '../../lib/ids.ts';
import { slugify } from '../auth/service.ts';

export function createOrgService(db: Db) {
  return {
    async create(userId: string, name: string): Promise<Org> {
      return db.transaction(async (tx) => {
        const org = { id: uuidv7(), name, slug: slugify(name) };
        await tx.insert(orgs).values(org);
        await tx.insert(memberships).values({ orgId: org.id, userId, role: 'owner' });
        return org;
      });
    },

    async listMembers(orgId: string): Promise<Member[]> {
      return db
        .select({ id: users.id, email: users.email, name: users.name, role: memberships.role })
        .from(memberships)
        .innerJoin(users, eq(users.id, memberships.userId))
        .where(eq(memberships.orgId, orgId))
        .orderBy(users.name);
    },

    async addMember(args: {
      orgId: string;
      actorRole: Role;
      email: string;
      role: Role;
    }): Promise<Member> {
      if (!canGrantRole(args.actorRole, args.role)) {
        throw forbidden(`A ${args.actorRole} cannot grant the ${args.role} role.`);
      }
      const [u] = await db
        .select()
        .from(users)
        .where(sql`lower(${users.email}) = ${args.email}`);
      if (!u) throw notFound('No user with this email. Ask them to sign up first.');
      const [existing] = await db
        .select()
        .from(memberships)
        .where(and(eq(memberships.orgId, args.orgId), eq(memberships.userId, u.id)));
      if (existing) throw conflict('This user is already a member.');
      await db.insert(memberships).values({ orgId: args.orgId, userId: u.id, role: args.role });
      return { id: u.id, email: u.email, name: u.name, role: args.role };
    },
  };
}
export type OrgService = ReturnType<typeof createOrgService>;
