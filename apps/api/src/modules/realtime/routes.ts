import { z } from 'zod';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { DomainEvent } from '@taskflow/contracts';
import type { Access } from '../access.ts';
import type { RealtimeHub } from './hub.ts';

export interface RealtimeRouteOptions {
  hub: RealtimeHub;
  access: Access;
  heartbeatMs: number;
}

// Server-Sent Events: one long HTTP response; the server writes "event:/data:" blocks.
// The browser's EventSource reconnects by itself after a network error.
export const realtimeRoutes: FastifyPluginAsyncZod<RealtimeRouteOptions> = async (app, opts) => {
  const open = new Set<() => void>();

  // app.close() waits for open connections. SSE responses never end on their own,
  // so end them ourselves when the server shuts down.
  app.addHook('preClose', async () => {
    for (const end of open) end();
  });

  app.get(
    '/orgs/:orgId/events',
    { schema: { tags: ['realtime'], params: z.object({ orgId: z.uuid() }) } },
    async (req, reply) => {
      const ctx = await opts.access.require(req, req.params.orgId, 'task:read');

      // We take over the raw socket. Fastify will not send a reply for this request.
      reply.hijack();
      const res = reply.raw;
      res.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache, no-transform',
        connection: 'keep-alive',
        'x-accel-buffering': 'no', // tell nginx not to buffer the stream
        'x-request-id': req.id,
      });
      // "retry" tells EventSource how long to wait before it reconnects.
      res.write('retry: 3000\n\n');
      res.write(`event: ready\ndata: {"orgId":"${ctx.orgId}"}\n\n`);

      const send = (event: DomainEvent) => {
        res.write(`id: ${event.id}\nevent: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
      };
      const unsubscribe = opts.hub.subscribe(ctx.orgId, send);
      // A comment line every few seconds keeps proxies from closing an idle connection.
      const heartbeat = setInterval(() => res.write(': ping\n\n'), opts.heartbeatMs);

      const end = () => {
        clearInterval(heartbeat);
        unsubscribe();
        open.delete(end);
        if (!res.writableEnded) res.end();
      };
      open.add(end);
      req.raw.on('close', end);
    },
  );
};
