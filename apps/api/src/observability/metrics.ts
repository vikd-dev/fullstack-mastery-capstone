import fp from 'fastify-plugin';
import type { FastifyInstance } from 'fastify';
import { Counter, Gauge, Histogram, Registry, collectDefaultMetrics } from 'prom-client';

export interface MetricsOptions {
  sseConnections: () => number;
}

// Prometheus metrics at GET /metrics (text format). Prometheus scrapes it every few seconds.
// Expose /metrics only on the internal network (or behind a token): it leaks internals.
export const metricsPlugin = fp(async (app: FastifyInstance, opts: MetricsOptions) => {
  // Own registry, not the global one: two app instances in one test process stay separate.
  const registry = new Registry();
  collectDefaultMetrics({ register: registry, prefix: 'taskflow_' }); // CPU, memory, event loop lag, GC

  // RED metrics: Rate, Errors, Duration. "route" is the pattern (/orgs/:orgId/tasks/:taskId),
  // never the raw URL: raw URLs make one time series per id and explode the cardinality.
  const duration = new Histogram({
    name: 'taskflow_http_request_duration_seconds',
    help: 'HTTP request duration',
    labelNames: ['method', 'route', 'status_code'],
    buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5],
    registers: [registry],
  });
  const errors = new Counter({
    name: 'taskflow_http_server_errors_total',
    help: 'Responses with status >= 500',
    labelNames: ['route'],
    registers: [registry],
  });
  registry.registerMetric(
    new Gauge({
      name: 'taskflow_sse_connections',
      help: 'Open Server-Sent Events connections on this instance',
      registers: [],
      // collect() runs on every scrape, so the value is always current.
      collect() {
        this.set(opts.sseConnections());
      },
    }),
  );

  app.addHook('onResponse', async (req, reply) => {
    const route = req.routeOptions.url ?? 'unknown';
    if (route === '/metrics') return;
    duration.observe(
      { method: req.method, route, status_code: String(reply.statusCode) },
      reply.elapsedTime / 1000,
    );
    if (reply.statusCode >= 500) errors.inc({ route });
  });

  app.get('/metrics', { logLevel: 'warn', schema: { hide: true } }, async (_req, reply) => {
    reply.header('content-type', registry.contentType);
    return registry.metrics();
  });
});
