import type { Readable } from 'node:stream';
import type { Attachment } from '@taskflow/contracts';
import { attachments, tasks, uuidv7, withTenant, type Db } from '@taskflow/db';
import { and, asc, eq } from '@taskflow/db/orm';
import { AppError, notFound } from '../../lib/errors.ts';
import { recordEvent } from '../events/record.ts';
import { signDownload } from './signing.ts';
import { storageKeyFor, type ObjectStorage } from './storage.ts';

type Row = typeof attachments.$inferSelect;

export function toAttachment(r: Row): Attachment {
  return {
    id: r.id,
    taskId: r.taskId,
    filename: r.filename,
    contentType: r.contentType,
    sizeBytes: r.sizeBytes,
    sha256: r.sha256,
    status: r.status,
    createdAt: r.createdAt.toISOString(),
  };
}

// "../../etc/passwd\r\n.txt" -> "passwd.txt": keep the base name, drop control characters.
export function safeFilename(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? 'file';
  const clean = [...base]
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      return code >= 0x20 && code !== 0x7f && ch !== '"';
    })
    .join('')
    .trim();
  return (clean || 'file').slice(0, 200);
}

export function createAttachmentService(
  db: Db,
  storage: ObjectStorage,
  opts: { signingSecret: string; urlTtlSeconds: number },
) {
  return {
    async assertTaskExists(orgId: string, taskId: string): Promise<{ projectId: string }> {
      const [t] = await withTenant(db, orgId, (tx) =>
        tx
          .select({ projectId: tasks.projectId })
          .from(tasks)
          .where(and(eq(tasks.orgId, orgId), eq(tasks.id, taskId))),
      );
      if (!t) throw notFound('Task not found.');
      return t;
    },

    // 1. Stream the bytes to storage (never buffer the whole file in memory).
    // 2. Insert the row and the outbox event in one transaction.
    // If step 2 fails, delete the stored file, so no orphan stays behind.
    async upload(args: {
      orgId: string;
      taskId: string;
      actorId: string;
      filename: string;
      contentType: string;
      body: Readable;
      // @fastify/multipart stops reading at the size limit and sets truncated = true.
      isTruncated: () => boolean;
    }): Promise<Attachment> {
      const { projectId } = await this.assertTaskExists(args.orgId, args.taskId);
      const id = uuidv7();
      const storageKey = storageKeyFor(args.orgId, id);
      try {
        const { sizeBytes } = await storage.put(storageKey, args.body);
        if (args.isTruncated())
          throw new AppError(413, 'Content Too Large', 'The file is too big.');
        return await withTenant(db, args.orgId, async (tx) => {
          const [row] = await tx
            .insert(attachments)
            .values({
              id,
              orgId: args.orgId,
              taskId: args.taskId,
              uploaderId: args.actorId,
              filename: safeFilename(args.filename),
              contentType: args.contentType,
              sizeBytes,
              storageKey,
            })
            .returning();
          const attachment = toAttachment(row!);
          await recordEvent(
            tx,
            {
              type: 'attachment.uploaded',
              orgId: args.orgId,
              actorId: args.actorId,
              data: { attachment, storageKey },
            },
            { summary: `attached "${attachment.filename}"`, projectId, taskId: args.taskId },
          );
          return attachment;
        });
      } catch (err) {
        await storage.delete(storageKey);
        throw err;
      }
    },

    async list(orgId: string, taskId: string): Promise<Attachment[]> {
      await this.assertTaskExists(orgId, taskId);
      const rows = await withTenant(db, orgId, (tx) =>
        tx
          .select()
          .from(attachments)
          .where(and(eq(attachments.orgId, orgId), eq(attachments.taskId, taskId)))
          .orderBy(asc(attachments.id)),
      );
      return rows.map(toAttachment);
    },

    async signedUrl(
      orgId: string,
      attachmentId: string,
    ): Promise<{ url: string; expiresAt: string }> {
      const [a] = await withTenant(db, orgId, (tx) =>
        tx
          .select({ id: attachments.id })
          .from(attachments)
          .where(and(eq(attachments.orgId, orgId), eq(attachments.id, attachmentId))),
      );
      if (!a) throw notFound('Attachment not found.');
      const exp = Math.floor(Date.now() / 1000) + opts.urlTtlSeconds;
      const sig = signDownload(opts.signingSecret, a.id, exp);
      return {
        url: `/files/${a.id}?exp=${exp}&sig=${sig}`,
        expiresAt: new Date(exp * 1000).toISOString(),
      };
    },

    // Used by the /files route AFTER the signature check. No tenant context: the signature
    // is the authorization. The app connects as the table owner, so RLS does not apply here.
    async findForDownload(id: string): Promise<Row | undefined> {
      const [r] = await db.select().from(attachments).where(eq(attachments.id, id));
      return r;
    },
  };
}
export type AttachmentService = ReturnType<typeof createAttachmentService>;
