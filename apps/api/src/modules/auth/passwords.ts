import { hash, verify } from '@node-rs/argon2';

// argon2id is the default algorithm of @node-rs/argon2.
// 19 MiB memory, 2 passes, 1 thread: the OWASP Password Storage Cheat Sheet minimum.
const OPTIONS = { memoryCost: 19_456, timeCost: 2, parallelism: 1 };

export function hashPassword(password: string): Promise<string> {
  return hash(password, OPTIONS);
}

export async function verifyPassword(phc: string, password: string): Promise<boolean> {
  try {
    return await verify(phc, password);
  } catch {
    return false;
  }
}

// When the email does not exist we still verify against this hash.
// Then "unknown email" and "wrong password" take the same time (no user enumeration by timing).
let dummy: Promise<string> | undefined;
export function dummyHash(): Promise<string> {
  dummy ??= hashPassword('dummy-password-for-timing');
  return dummy;
}
