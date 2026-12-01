import { describe, expect, it } from 'vitest';
import { LoginSchema, ROLES, can, canGrantRole, type Action, type Role } from '../src/index.ts';

describe('RBAC policy', () => {
  // A table test documents the policy better than prose.
  const expected: Record<Action, Role[]> = {
    'project:read': ['owner', 'admin', 'member', 'viewer'],
    'project:create': ['owner', 'admin'],
    'task:read': ['owner', 'admin', 'member', 'viewer'],
    'task:create': ['owner', 'admin', 'member'],
    'task:update': ['owner', 'admin', 'member'],
    'task:delete': ['owner', 'admin'],
    'comment:create': ['owner', 'admin', 'member'],
    'member:read': ['owner', 'admin', 'member', 'viewer'],
    'member:add': ['owner', 'admin'],
  };
  for (const [action, allowed] of Object.entries(expected) as [Action, Role[]][]) {
    for (const role of ROLES) {
      it(`${role} ${allowed.includes(role) ? 'can' : 'cannot'} ${action}`, () => {
        expect(can(role, action)).toBe(allowed.includes(role));
      });
    }
  }

  it('only owners grant admin', () => {
    expect(canGrantRole('owner', 'admin')).toBe(true);
    expect(canGrantRole('admin', 'admin')).toBe(false);
    expect(canGrantRole('admin', 'viewer')).toBe(true);
    expect(canGrantRole('member', 'viewer')).toBe(false);
  });
});

describe('LoginSchema', () => {
  it('lower-cases the email', () => {
    expect(LoginSchema.parse({ email: 'Ann@Example.com', password: 'x' }).email).toBe(
      'ann@example.com',
    );
  });
});
