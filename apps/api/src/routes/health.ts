import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { HealthSchema } from '@taskflow/contracts';

export interface ReadinessCheck {
  name: string;
  check: () => Promise<void>;
}

async function withTimeout(p: Promise<void>, ms: number): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      p,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`timeout after ${ms}ms`)), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

const ReadySchema = z.object({
  status: z.enum(['ok', 'fail']),
  checks: z.record(z.string(), z.string()),
});

// Liveness: "is the process alive and the event loop not stuck?"
// It must NOT check the database. A slow database must not make the orchestrator kill the pod.
// Readiness: "can this instance serve traffic now?" It checks the dependencies.
// A failing readiness probe takes the pod out of the load balancer, but does not restart it.
export const healthRoutes: FastifyPluginAsyncZod<{ checks?: ReadinessCheck[] }> = async (
  app,
  opts,
) => {
  app.get(
    '/health/live',
    { schema: { response: { 200: HealthSchema } }, logLevel: 'warn' },
    async () => ({ status: 'ok' as const }),
  );

  app.get(
    '/health/ready',
    { schema: { response: { 200: ReadySchema, 503: ReadySchema } }, logLevel: 'warn' },
    async (_req, reply) => {
      const results: Record<string, string> = {};
      let ok = true;
      await Promise.all(
        (opts.checks ?? []).map(async (c) => {
          try {
            await withTimeout(c.check(), 1000);
            results[c.name] = 'ok';
          } catch (err) {
            ok = false;
            results[c.name] = err instanceof Error ? err.message : 'failed';
          }
        }),
      );
      return reply.code(ok ? 200 : 503).send({ status: ok ? 'ok' : 'fail', checks: results });
    },
  );
};
