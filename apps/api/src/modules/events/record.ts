import type { DomainEvent } from '@taskflow/contracts';
import { activities, outbox, uuidv7, type Tx } from '@taskflow/db';

// Distributive Omit: keeps the discriminated union intact.
type NewEvent = DomainEvent extends infer E
  ? E extends DomainEvent
    ? Omit<E, 'id' | 'occurredAt'>
    : never
  : never;

// Call inside the SAME transaction as the business change.
// Writes one outbox row (for the worker) and one activity row (for the feed).
export async function recordEvent(
  tx: Tx,
  input: NewEvent,
  activity: { summary: string; projectId: string | null; taskId: string | null },
): Promise<DomainEvent> {
  const event = { ...input, id: uuidv7(), occurredAt: new Date().toISOString() } as DomainEvent;
  await tx
    .insert(outbox)
    .values({ id: event.id, orgId: event.orgId, type: event.type, payload: event });
  await tx.insert(activities).values({
    id: uuidv7(),
    orgId: event.orgId,
    actorId: event.actorId,
    projectId: activity.projectId,
    taskId: activity.taskId,
    type: event.type,
    summary: activity.summary,
  });
  return event;
}
