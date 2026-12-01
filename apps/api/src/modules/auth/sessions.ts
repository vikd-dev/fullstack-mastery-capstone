import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt, sql } from 'drizzle-orm';
import type { User } from '@taskflow/contracts';
import type { Db } from '../../db/client.ts';
import { sessions, users } from '../../db/schema.ts';

export const SESSION_COOKIE = 'tf_session';
// After rotation the old token stays valid for a short time. Parallel requests
// that still carry the old cookie then do not fail.
const ROTATION_GRACE_SECONDS = 30;

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export interface ResolvedSession {
  sessionId: string;
  user: User;
  createdAt: Date;
}

export function createSessionStore(db: Db, opts: { ttlSeconds: number }) {
  return {
    async create(userId: string, userAgent: string | undefined): Promise<string> {
      // 32 random bytes = 256 bits. Nobody can guess it.
      const token = randomBytes(32).toString('base64url');
      await db.insert(sessions).values({
        id: hashToken(token),
        userId,
        userAgent: userAgent?.slice(0, 200),
        expiresAt: new Date(Date.now() + opts.ttlSeconds * 1000),
      });
      return token;
    },

    async resolve(token: string): Promise<ResolvedSession | undefined> {
      const [row] = await db
        .select({
          sessionId: sessions.id,
          createdAt: sessions.createdAt,
          id: users.id,
          email: users.email,
          name: users.name,
        })
        .from(sessions)
        .innerJoin(users, eq(users.id, sessions.userId))
        .where(and(eq(sessions.id, hashToken(token)), gt(sessions.expiresAt, sql`now()`)));
      if (!row) return undefined;
      return {
        sessionId: row.sessionId,
        createdAt: row.createdAt,
        user: { id: row.id, email: row.email, name: row.name },
      };
    },

    // Rotation: issue a new token and retire the old one.
    // A stolen old cookie then stops working soon.
    async rotate(old: ResolvedSession, userAgent: string | undefined): Promise<string> {
      const token = await this.create(old.user.id, userAgent);
      await db
        .update(sessions)
        .set({
          expiresAt: sql`least(${sessions.expiresAt}, now() + make_interval(secs => ${ROTATION_GRACE_SECONDS}))`,
        })
        .where(eq(sessions.id, old.sessionId));
      return token;
    },

    async destroy(sessionId: string): Promise<void> {
      await db.delete(sessions).where(eq(sessions.id, sessionId));
    },

    async destroyAllForUser(userId: string): Promise<void> {
      await db.delete(sessions).where(eq(sessions.userId, userId));
    },
  };
}
export type SessionStore = ReturnType<typeof createSessionStore>;
