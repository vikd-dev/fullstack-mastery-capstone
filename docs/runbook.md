# TaskFlow runbook

## Health

| Endpoint            | Meaning                                                                              | Used by                                    |
| ------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------ |
| `GET /health/live`  | The process runs and the event loop answers. No dependency checks.                   | Liveness probe: restart on failure         |
| `GET /health/ready` | Database `select 1` and Redis `PING` answer within 1 s. 503 lists the failing check. | Readiness probe: remove from load balancer |

During shutdown Fastify answers 503, so the load balancer stops sending traffic before the process exits.

## Metrics (`GET /metrics`, Prometheus text format)

| Metric                                                                                 | Alert idea                                                 |
| -------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `taskflow_http_request_duration_seconds` (histogram, `method`, `route`, `status_code`) | p99 > 500 ms for 10 min                                    |
| `taskflow_http_server_errors_total` (`route`)                                          | rate > 1% of requests for 5 min                            |
| `taskflow_sse_connections`                                                             | sudden drop to 0 on all instances (Redis or proxy problem) |
| `taskflow_nodejs_eventloop_lag_seconds`                                                | p99 > 100 ms (CPU-bound code on the main thread)           |

Expose `/metrics` only on the internal network.

## Tracing

Start the API with `TRACING=console` to print spans, or `TRACING=otlp` plus
`OTEL_EXPORTER_OTLP_ENDPOINT=http://collector:4318` to send them to a collector.
Each HTTP request is a root span; each SQL query is a child span.

## Logs

JSON lines (pino). Every request log has `reqId`; the response has the same value in `X-Request-Id`.
Ask a user for the `X-Request-Id` (or the `requestId` in a problem+json body) and search for it.

## Incidents

### Live updates stopped

1. `taskflow_sse_connections` > 0? If 0, check the proxy (`proxy_buffering off`, read timeout).
2. Is the worker running? Live updates go through the outbox relay.
3. Unpublished outbox rows: `select count(*), min(created_at) from outbox where published_at is null;`
   A growing count means the relay is down or failing (see worker logs, "relay failed").
4. Redis reachable from API and worker? `/health/ready` shows the API side.

### Users get 412 Precondition Failed often

Two people edit the same task at the same time, or the web app sends an old version.
Normal in small numbers. A spike after a deploy points to a client bug (stale cache).

### Login returns 429

The login rate limit is 5 attempts per minute per IP + email (Redis keys `taskflow:rl:*`).
To unblock one user: `redis-cli --scan --pattern 'taskflow:rl:*login*<email>*'` then `DEL` the key.

### Mails not sent

Check BullMQ failed jobs (queue `events`): job attempts use exponential backoff, 5 attempts.
The dev "mail provider" writes files to `.data/mailbox/` and lines to `mailbox.log`.

### Disk full on file storage

Attachments live under `FILES_DIR/<orgId>/<attachmentId>`. Move to object storage (S3) for production.

## Deploy order

1. Run migrations (`pnpm --filter @taskflow/api db:migrate`) as a separate job.
   Migrations must be backward compatible with the running version (expand, then contract).
2. Roll out the API (readiness gates traffic).
3. Roll out the worker. Jobs are idempotent; two worker versions can overlap.
4. Roll out the web app (hashed assets; `index.html` is not cached).
