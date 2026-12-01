import { randomBytes } from 'node:crypto';

// UUID version 7 (RFC 9562): 48 bits of Unix time in ms, then random bits.
// IDs sort by creation time, so "order by id" is also "order by age".
// B-tree inserts go to the right edge of the index, which keeps the index compact.
export function uuidv7(now: number = Date.now()): string {
  const b = randomBytes(16);
  b.writeUIntBE(now, 0, 6); // bytes 0-5: timestamp
  b[6] = (b[6]! & 0x0f) | 0x70; // version 7
  b[8] = (b[8]! & 0x3f) | 0x80; // variant 10xx
  const h = b.toString('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
