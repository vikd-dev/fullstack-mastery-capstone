import { describe, expect, it } from 'vitest';
import { createDatabase } from '../src/db/client.ts';
import { tasks } from '../src/db/schema.ts';
import { seedDemo } from '../src/db/seed.ts';

describe('seedDemo', () => {
  it('creates the demo data once', async () => {
    const database = createDatabase('memory://');
    await database.migrate();
    const first = await seedDemo(database.db);
    const second = await seedDemo(database.db);
    expect(first.created).toBe(true);
    expect(second).toEqual({ orgId: first.orgId, created: false });
    expect(await database.db.$count(tasks)).toBe(3);
    await database.close();
  });
});
