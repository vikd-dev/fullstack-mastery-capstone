import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { HealthSchema } from '@taskflow/contracts';

// Liveness: "is the process alive and the event loop not stuck?"
// It must NOT check the database. A slow database must not make the orchestrator kill the pod.
export const healthRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    '/health/live',
    { schema: { response: { 200: HealthSchema } }, logLevel: 'warn' },
    async () => ({ status: 'ok' as const }),
  );
};
