import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, rm, stat } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

// The app talks to this interface only. LocalDiskStorage is for dev and tests.
// In production, write an S3Storage with the same three methods:
//   put -> PutObject via @aws-sdk/lib-storage Upload (multipart for big files)
//   get -> GetObject Body stream
//   delete -> DeleteObject
// With S3 you would also hand out S3 presigned URLs instead of our own signed URLs.
export interface ObjectStorage {
  put(key: string, body: Readable): Promise<{ sizeBytes: number }>;
  get(key: string): Readable;
  delete(key: string): Promise<void>;
}

export class LocalDiskStorage implements ObjectStorage {
  private readonly root: string;

  constructor(root: string) {
    this.root = resolve(root);
  }

  // Keys come from our code (orgId/uuid), but we still block "../" path traversal.
  private pathFor(key: string): string {
    const p = resolve(this.root, key);
    if (!p.startsWith(this.root + sep)) throw new Error('Invalid storage key');
    return p;
  }

  async put(key: string, body: Readable): Promise<{ sizeBytes: number }> {
    const p = this.pathFor(key);
    await mkdir(dirname(p), { recursive: true });
    // pipeline() handles back-pressure and closes both streams on error.
    await pipeline(body, createWriteStream(p, { flags: 'wx' }));
    return { sizeBytes: (await stat(p)).size };
  }

  get(key: string): Readable {
    return createReadStream(this.pathFor(key));
  }

  async delete(key: string): Promise<void> {
    await rm(this.pathFor(key), { force: true });
  }
}

export function storageKeyFor(orgId: string, attachmentId: string): string {
  return join(orgId, attachmentId);
}
