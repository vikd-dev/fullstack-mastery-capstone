import { describe, expect, it } from 'vitest';
import { CreateTaskSchema, UpdateTaskSchema, etagOf } from '../src/index.ts';

describe('task contracts', () => {
  it('fills defaults on create', () => {
    const t = CreateTaskSchema.parse({ title: '  Write docs ' });
    expect(t).toMatchObject({ title: 'Write docs', status: 'todo', priority: 'medium' });
  });

  it('rejects an empty patch', () => {
    expect(UpdateTaskSchema.safeParse({}).success).toBe(false);
  });

  it('rejects an unknown status', () => {
    expect(UpdateTaskSchema.safeParse({ status: 'blocked' }).success).toBe(false);
  });

  it('formats a strong ETag', () => {
    expect(etagOf(3)).toBe('"3"');
  });
});
