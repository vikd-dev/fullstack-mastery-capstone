import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.ts';

describe('loadConfig', () => {
  it('applies defaults', () => {
    const c = loadConfig({});
    expect(c.PORT).toBe(3700);
    expect(c.NODE_ENV).toBe('development');
  });

  it('coerces PORT from a string', () => {
    expect(loadConfig({ PORT: '3705' }).PORT).toBe(3705);
  });

  it('fails fast with a clear message', () => {
    expect(() => loadConfig({ PORT: 'abc' })).toThrow(/PORT/);
  });
});
