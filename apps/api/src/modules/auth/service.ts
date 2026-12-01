import { eq, sql } from 'drizzle-orm';
import type { LoginSchema, Me, SignupSchema, User } from '@taskflow/contracts';
import type { z } from 'zod';
import type { Db } from '../../db/client.ts';
import { memberships, orgs, users } from '../../db/schema.ts';
import { conflict, unauthorized } from '../../lib/errors.ts';
import { uuidv7 } from '../../lib/ids.ts';
import { dummyHash, hashPassword, verifyPassword } from './passwords.ts';

export function slugify(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
  return `${base || 'org'}-${uuidv7().slice(-6)}`;
}

export function createAuthService(db: Db) {
  return {
    async signup(input: z.output<typeof SignupSchema>): Promise<User & { orgId: string }> {
      const passwordHash = await hashPassword(input.password);
      return db.transaction(async (tx) => {
        const [taken] = await tx
          .select({ id: users.id })
          .from(users)
          .where(sql`lower(${users.email}) = ${input.email}`);
        if (taken) throw conflict('This email is already registered.');
        const userId = uuidv7();
        const orgId = uuidv7();
        await tx
          .insert(users)
          .values({ id: userId, email: input.email, name: input.name, passwordHash });
        await tx
          .insert(orgs)
          .values({ id: orgId, name: input.orgName, slug: slugify(input.orgName) });
        await tx.insert(memberships).values({ orgId, userId, role: 'owner' });
        return { id: userId, email: input.email, name: input.name, orgId };
      });
    },

    async login(input: z.output<typeof LoginSchema>): Promise<User> {
      const [u] = await db
        .select()
        .from(users)
        .where(sql`lower(${users.email}) = ${input.email}`);
      // Same work and the same message for "no such user" and "wrong password".
      const ok = await verifyPassword(u?.passwordHash ?? (await dummyHash()), input.password);
      if (!u || !u.passwordHash || !ok) throw unauthorized('Email or password is wrong.');
      return { id: u.id, email: u.email, name: u.name };
    },

    async me(user: User): Promise<Me> {
      const rows = await db
        .select({ orgId: orgs.id, orgName: orgs.name, role: memberships.role })
        .from(memberships)
        .innerJoin(orgs, eq(orgs.id, memberships.orgId))
        .where(eq(memberships.userId, user.id))
        .orderBy(orgs.name);
      return { user, memberships: rows };
    },
  };
}
export type AuthService = ReturnType<typeof createAuthService>;
