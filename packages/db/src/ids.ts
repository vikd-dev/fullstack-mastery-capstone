import { randomBytes } from 'node:crypto';

// UUID version 7 (RFC 9562): 48 bits of Unix time in ms, then a counter and random bits.
// IDs sort by creation time, so "order by id" is also "order by age".
// B-tree inserts go to the right edge of the index, which keeps the index compact.
//
// Inside one millisecond we use a 12-bit counter (RFC 9562 "method 1"), so IDs made
// by this process are strictly increasing. Without it, two IDs from the same
// millisecond sort randomly.
let lastMs = -1;
let seq = 0;

export function uuidv7(now: number = Date.now()): string {
  if (now > lastMs) {
    lastMs = now;
    seq = randomBytes(2).readUInt16BE(0) & 0x7ff; // random start, room to count up
  } else {
    seq++;
    if (seq > 0xfff) {
      lastMs++; // counter overflow: borrow the next millisecond
      seq = 0;
    }
  }
  const b = randomBytes(16);
  b.writeUIntBE(lastMs, 0, 6); // bytes 0-5: timestamp
  b[6] = 0x70 | (seq >> 8); // version 7 + high 4 bits of the counter
  b[7] = seq & 0xff; // low 8 bits of the counter
  b[8] = (b[8]! & 0x3f) | 0x80; // variant 10xx
  const h = b.toString('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
