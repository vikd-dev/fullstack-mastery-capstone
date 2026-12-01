import { eq } from 'drizzle-orm';
import type { Db } from './client.ts';
import { memberships, orgs, projects, tasks, users } from './schema.ts';
import { uuidv7 } from '../lib/ids.ts';
import { hashPassword } from '../modules/auth/passwords.ts';

// Local demo only. Never use a fixed password outside your laptop.
export const DEMO_PASSWORD = 'taskflow-demo-pass';

export const DEMO_USERS = [
  { email: 'owner@example.com', name: 'Olivia Owner', role: 'owner' },
  { email: 'admin@example.com', name: 'Adam Admin', role: 'admin' },
  { email: 'member@example.com', name: 'Mia Member', role: 'member' },
  { email: 'viewer@example.com', name: 'Victor Viewer', role: 'viewer' },
] as const;

// Creates one demo org with four users (one per role), one project and a few tasks.
// Safe to run twice: it stops if the demo org exists.
export async function seedDemo(db: Db): Promise<{ orgId: string; created: boolean }> {
  const [existing] = await db.select().from(orgs).where(eq(orgs.slug, 'demo'));
  if (existing) return { orgId: existing.id, created: false };

  const passwordHash = await hashPassword(DEMO_PASSWORD);
  return db.transaction(async (tx) => {
    const orgId = uuidv7();
    await tx.insert(orgs).values({ id: orgId, name: 'Demo Org', slug: 'demo' });
    const ids: string[] = [];
    for (const u of DEMO_USERS) {
      const id = uuidv7();
      ids.push(id);
      await tx.insert(users).values({ id, email: u.email, name: u.name, passwordHash });
      await tx.insert(memberships).values({ orgId, userId: id, role: u.role });
    }
    const projectId = uuidv7();
    await tx
      .insert(projects)
      .values({ id: projectId, orgId, name: 'Website relaunch', description: 'Demo project' });
    const demoTasks = [
      { title: 'Draft the landing page copy', status: 'todo' as const },
      { title: 'Set up analytics', status: 'in_progress' as const },
      { title: 'Choose a colour palette', status: 'done' as const },
    ];
    for (const t of demoTasks) {
      await tx.insert(tasks).values({ id: uuidv7(), orgId, projectId, assigneeId: ids[2]!, ...t });
    }
    return { orgId, created: true };
  });
}
