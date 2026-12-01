import { z } from 'zod';
import { IdSchema } from './common.ts';

export const ROLES = ['owner', 'admin', 'member', 'viewer'] as const;
export const RoleSchema = z.enum(ROLES);
export type Role = z.infer<typeof RoleSchema>;

const Email = z
  .email()
  .max(254)
  .transform((e) => e.toLowerCase());
// Length beats complexity rules (NIST SP 800-63B). Cap the length: argon2 cost grows with input.
const Password = z.string().min(12, 'Use at least 12 characters').max(128);

export const SignupSchema = z.object({
  email: Email,
  password: Password,
  name: z.string().trim().min(1).max(100),
  orgName: z.string().trim().min(1).max(100),
});
export type SignupInput = z.input<typeof SignupSchema>;

export const LoginSchema = z.object({
  email: Email,
  password: z.string().min(1).max(128),
});
export type LoginInput = z.input<typeof LoginSchema>;

export const UserSchema = z.object({ id: IdSchema, email: z.string(), name: z.string() });
export type User = z.infer<typeof UserSchema>;

export const MembershipSchema = z.object({
  orgId: IdSchema,
  orgName: z.string(),
  role: RoleSchema,
});
export type Membership = z.infer<typeof MembershipSchema>;

export const MeSchema = z.object({ user: UserSchema, memberships: z.array(MembershipSchema) });
export type Me = z.infer<typeof MeSchema>;

export const CreateOrgSchema = z.object({ name: z.string().trim().min(1).max(100) });
export const OrgSchema = z.object({ id: IdSchema, name: z.string(), slug: z.string() });
export type Org = z.infer<typeof OrgSchema>;

export const MemberSchema = UserSchema.extend({ role: RoleSchema });
export type Member = z.infer<typeof MemberSchema>;

export const AddMemberSchema = z.object({ email: Email, role: RoleSchema });

// RBAC policy. One table, shared by the API (enforces) and the web app (hides buttons).
// The server is the only real check; the UI copy is for user experience.
export const PERMISSIONS = {
  'project:read': ['owner', 'admin', 'member', 'viewer'],
  'project:create': ['owner', 'admin'],
  'task:read': ['owner', 'admin', 'member', 'viewer'],
  'task:create': ['owner', 'admin', 'member'],
  'task:update': ['owner', 'admin', 'member'],
  'task:delete': ['owner', 'admin'],
  'comment:create': ['owner', 'admin', 'member'],
  'member:read': ['owner', 'admin', 'member', 'viewer'],
  'member:add': ['owner', 'admin'],
} as const satisfies Record<string, readonly Role[]>;
export type Action = keyof typeof PERMISSIONS;

export function can(role: Role, action: Action): boolean {
  return (PERMISSIONS[action] as readonly Role[]).includes(role);
}

// Only an owner can create owners or admins. Admins can add members and viewers.
export function canGrantRole(actor: Role, target: Role): boolean {
  if (actor === 'owner') return true;
  if (actor === 'admin') return target === 'member' || target === 'viewer';
  return false;
}
