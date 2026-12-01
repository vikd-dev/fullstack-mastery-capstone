import { z } from 'zod';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { AttachmentSchema, SignedUrlSchema } from '@taskflow/contracts';
import { badRequest, forbidden, notFound } from '../../lib/errors.ts';
import type { Access } from '../access.ts';
import type { AttachmentService } from './service.ts';
import { verifyDownload } from './signing.ts';
import type { ObjectStorage } from './storage.ts';

export interface AttachmentRouteOptions {
  attachments: AttachmentService;
  storage: ObjectStorage;
  access: Access;
  signingSecret: string;
  maxUploadBytes: number;
}

const TaskParams = z.object({ orgId: z.uuid(), taskId: z.uuid() });

export const attachmentRoutes: FastifyPluginAsyncZod<AttachmentRouteOptions> = async (
  app,
  opts,
) => {
  const { attachments, storage, access } = opts;

  app.post(
    '/orgs/:orgId/tasks/:taskId/attachments',
    { schema: { tags: ['attachments'], params: TaskParams, response: { 201: AttachmentSchema } } },
    async (req, reply) => {
      const ctx = await access.require(req, req.params.orgId, 'task:update');
      // req.file() gives a stream. Nothing is buffered in memory or written to a temp file.
      // Over the size limit the stream ends early and file.file.truncated becomes true.
      const file = await req.file({ limits: { fileSize: opts.maxUploadBytes, files: 1 } });
      if (!file) throw badRequest('Send one file in a multipart/form-data request.');
      const attachment = await attachments.upload({
        orgId: ctx.orgId,
        taskId: req.params.taskId,
        actorId: ctx.userId,
        filename: file.filename,
        contentType: file.mimetype || 'application/octet-stream',
        body: file.file,
        isTruncated: () => file.file.truncated,
      });
      return reply.code(201).send(attachment);
    },
  );

  app.get(
    '/orgs/:orgId/tasks/:taskId/attachments',
    {
      schema: {
        tags: ['attachments'],
        params: TaskParams,
        response: { 200: z.array(AttachmentSchema) },
      },
    },
    async (req) => {
      await access.require(req, req.params.orgId, 'task:read');
      return attachments.list(req.params.orgId, req.params.taskId);
    },
  );

  app.get(
    '/orgs/:orgId/attachments/:attachmentId/download-url',
    {
      schema: {
        tags: ['attachments'],
        params: z.object({ orgId: z.uuid(), attachmentId: z.uuid() }),
        response: { 200: SignedUrlSchema },
      },
    },
    async (req) => {
      await access.require(req, req.params.orgId, 'task:read');
      return attachments.signedUrl(req.params.orgId, req.params.attachmentId);
    },
  );

  // No session needed: a valid signature is the permission. Works for <img src> and links.
  app.get(
    '/files/:id',
    {
      schema: {
        tags: ['attachments'],
        params: z.object({ id: z.uuid() }),
        querystring: z.object({ exp: z.coerce.number().int(), sig: z.string().max(100) }),
      },
    },
    async (req, reply) => {
      const { id } = req.params;
      if (!verifyDownload(opts.signingSecret, id, req.query.exp, req.query.sig)) {
        throw forbidden('The link is invalid or expired.');
      }
      const a = await attachments.findForDownload(id);
      if (!a) throw notFound('File not found.');
      return (
        reply
          .header('content-type', a.contentType)
          .header('content-length', a.sizeBytes)
          // "attachment" makes the browser download instead of render: an uploaded HTML file
          // cannot run scripts on our origin. helmet also sets X-Content-Type-Options: nosniff.
          .header(
            'content-disposition',
            `attachment; filename="${a.filename}"; filename*=UTF-8''${encodeURIComponent(a.filename)}`,
          )
          .header('cache-control', 'private, max-age=300')
          .send(storage.get(a.storageKey))
      );
    },
  );
};
