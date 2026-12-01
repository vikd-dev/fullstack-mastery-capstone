import { describe, expect, it } from 'vitest';
import { uuidv7 } from '../src/ids.ts';

describe('uuidv7', () => {
  it('has version 7 and variant bits', () => {
    const id = uuidv7();
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it('sorts by time', () => {
    const a = uuidv7(Date.now() + 1000);
    const b = uuidv7(Date.now() + 2000);
    expect(a < b).toBe(true);
  });

  it('is strictly increasing inside one millisecond', () => {
    const ids = Array.from({ length: 1000 }, () => uuidv7());
    expect(ids.toSorted()).toEqual(ids);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
