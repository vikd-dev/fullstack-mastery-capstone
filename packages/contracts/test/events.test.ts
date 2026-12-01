import { describe, expect, it } from 'vitest';
import { DomainEventSchema, channelForOrg } from '../src/index.ts';

const id = '01900000-0000-7000-8000-000000000001';

describe('DomainEventSchema', () => {
  it('parses a task.deleted event', () => {
    const e = DomainEventSchema.parse({
      id,
      orgId: id,
      actorId: null,
      occurredAt: '2026-01-01T00:00:00.000Z',
      type: 'task.deleted',
      data: { taskId: id, projectId: id },
    });
    expect(e.type).toBe('task.deleted');
  });

  it('rejects an unknown event type', () => {
    const r = DomainEventSchema.safeParse({
      id,
      orgId: id,
      actorId: null,
      occurredAt: '2026-01-01T00:00:00.000Z',
      type: 'task.exploded',
      data: {},
    });
    expect(r.success).toBe(false);
  });

  it('builds the org channel name', () => {
    expect(channelForOrg('abc')).toBe('taskflow:org:abc');
  });
});
