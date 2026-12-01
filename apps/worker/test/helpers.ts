import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DomainEvent } from '@taskflow/contracts';
import {
  createDatabase,
  memberships,
  orgs,
  outbox,
  projects,
  tasks,
  users,
  uuidv7,
  type Database,
} from '@taskflow/db';

export const REDIS_URL = 'redis://127.0.0.1:6395';

export async function tempDir(prefix: string): Promise<string> {
  return mkdtemp(join(tmpdir(), `taskflow-${prefix}-`));
}

export async function setupDb(): Promise<{
  database: Database;
  orgId: string;
  actorId: string;
  assigneeId: string;
  projectId: string;
  taskId: string;
}> {
  const database = createDatabase('memory://');
  await database.migrate();
  const db = database.db;
  const orgId = uuidv7();
  const actorId = uuidv7();
  const assigneeId = uuidv7();
  const projectId = uuidv7();
  const taskId = uuidv7();
  await db.insert(orgs).values({ id: orgId, name: 'Org', slug: `o-${orgId}` });
  await db.insert(users).values([
    { id: actorId, email: 'actor@example.com', name: 'Actor' },
    { id: assigneeId, email: 'assignee@example.com', name: 'Assignee' },
  ]);
  await db.insert(memberships).values([
    { orgId, userId: actorId, role: 'member' },
    { orgId, userId: assigneeId, role: 'member' },
  ]);
  await db.insert(projects).values({ id: projectId, orgId, name: 'P' });
  await db.insert(tasks).values({ id: taskId, orgId, projectId, title: 'Write tests', assigneeId });
  return { database, orgId, actorId, assigneeId, projectId, taskId };
}

export function taskCreatedEvent(args: {
  orgId: string;
  actorId: string;
  projectId: string;
  taskId: string;
  assigneeId: string | null;
}): DomainEvent {
  const now = new Date().toISOString();
  return {
    id: uuidv7(),
    type: 'task.created',
    orgId: args.orgId,
    actorId: args.actorId,
    occurredAt: now,
    data: {
      task: {
        id: args.taskId,
        orgId: args.orgId,
        projectId: args.projectId,
        title: 'Write tests',
        description: '',
        status: 'todo',
        priority: 'medium',
        assigneeId: args.assigneeId,
        dueDate: null,
        version: 1,
        createdAt: now,
        updatedAt: now,
      },
    },
  };
}

export async function insertOutbox(database: Database, event: DomainEvent): Promise<void> {
  await database.db
    .insert(outbox)
    .values({ id: event.id, orgId: event.orgId, type: event.type, payload: event });
}
