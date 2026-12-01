// OpenTelemetry tracing. Load it BEFORE the app, so it can patch http and pg:
//   node --import ./src/observability/tracing.ts src/server.ts
// TRACING=console  -> print spans to stdout (learning, local debugging)
// TRACING=otlp     -> send spans to OTEL_EXPORTER_OTLP_ENDPOINT (Jaeger, Tempo, Honeycomb...)
// TRACING=off      -> do nothing (default)
import { register } from 'node:module';
import { NodeSDK } from '@opentelemetry/sdk-node';
import {
  BatchSpanProcessor,
  ConsoleSpanExporter,
  SimpleSpanProcessor,
  type SpanProcessor,
} from '@opentelemetry/sdk-trace';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http';
import { PgInstrumentation } from '@opentelemetry/instrumentation-pg';

const mode = process.env.TRACING ?? 'off';

if (mode === 'console' || mode === 'otlp') {
  // ESM modules cannot be patched after load. This hook lets OpenTelemetry
  // wrap modules while Node imports them.
  register('@opentelemetry/instrumentation/hook.mjs', import.meta.url);

  const processor: SpanProcessor =
    mode === 'console'
      ? new SimpleSpanProcessor({ exporter: new ConsoleSpanExporter() })
      : new BatchSpanProcessor({ exporter: new OTLPTraceExporter() });

  const sdk = new NodeSDK({
    serviceName: process.env.OTEL_SERVICE_NAME ?? 'taskflow-api',
    spanProcessors: [processor],
    instrumentations: [
      // One span per incoming and outgoing HTTP request. Skip noisy probes.
      new HttpInstrumentation({
        ignoreIncomingRequestHook: (req) => /^\/(health|metrics)/.test(req.url ?? ''),
      }),
      // One span per SQL query, as a child of the HTTP span.
      new PgInstrumentation({ enhancedDatabaseReporting: false }),
    ],
  });
  sdk.start();
  process.once('beforeExit', () => void sdk.shutdown());
}
