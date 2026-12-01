import { describe, expect, it } from 'vitest';
import { uuidv7 } from '@taskflow/db';
import { decodeCursor, encodeCursor } from '../src/lib/cursor.ts';

describe('cursor', () => {
  it('round-trips', () => {
    const id = uuidv7();
    expect(decodeCursor(encodeCursor(id))).toBe(id);
  });

  it('rejects garbage', () => {
    expect(() => decodeCursor('bm9wZQ')).toThrow(/Invalid cursor/);
  });
});
