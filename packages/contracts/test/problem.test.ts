import { describe, expect, it } from 'vitest';
import { ProblemSchema } from '../src/index.ts';

describe('ProblemSchema', () => {
  it('accepts a minimal problem', () => {
    const p = ProblemSchema.parse({ type: 'about:blank', title: 'Not Found', status: 404 });
    expect(p.status).toBe(404);
  });

  it('rejects a problem without a status', () => {
    expect(ProblemSchema.safeParse({ type: 'about:blank', title: 'x' }).success).toBe(false);
  });
});
