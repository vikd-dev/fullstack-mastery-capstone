# TaskFlow

A multi-tenant task-management SaaS (a small Linear/Trello), built in six weekly stages.
Organizations have members with roles, projects, tasks, comments, an activity feed,
file attachments and live updates.

Each stage is one git commit with a tag:

| Tag      | Stage               | What it adds                                                                                                                                      |
| -------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `week-1` | Foundation          | pnpm workspace, strict TypeScript, Fastify skeleton, zod config, pino logs with request id, problem+json errors, graceful shutdown                |
| `week-2` | Data and API        | Drizzle schema + migrations, repositories, services, REST for projects/tasks/comments, cursor pagination, ETag/If-Match, Idempotency-Key, OpenAPI |
| `week-3` | Auth and tenancy    | argon2id, server-side sessions, CSRF Origin check, RBAC, row-level security, Redis rate limit, helmet, CORS                                       |
| `week-4` | Async and real time | transactional outbox, worker (relay, BullMQ jobs), activity feed, SSE over Redis pub/sub, streamed uploads, signed URLs                           |
| `week-5` | Web app             | React 19, TanStack Query, React Router, react-hook-form + shared zod, optimistic board, live updates                                              |
| `week-6` | Ship it             | Playwright E2E, /metrics, tracing, /health/ready, Dockerfiles, compose, CI, load smoke test, runbook, ADRs                                        |

```bash
git checkout week-3        # the app at the end of week 3
git diff week-2 week-3     # what week 3 changed
git checkout main          # back to the final version
```

## Architecture

```mermaid
flowchart LR
  B["Browser<br/>React SPA"] -->|"/api/* (same origin)"| P["Vite dev proxy<br/>or nginx"]
  P --> A1["API instance A<br/>Fastify"]
  P --> A2["API instance B<br/>Fastify"]
  A1 & A2 -->|"SQL + RLS"| PG[("PostgreSQL<br/>PGlite in dev")]
  A1 & A2 -->|"rate limit, PSUBSCRIBE"| R[("Redis")]
  W["Worker<br/>relay + BullMQ"] -->|"read outbox"| PG
  W -->|"jobs + PUBLISH"| R
  W --> M["Mailbox files"]
  A1 & A2 & W --> F["File storage<br/>local folder / S3"]
  A1 & A2 -.->|"SSE"| B
```

One request that changes data:

1. The browser sends `PATCH /api/orgs/:orgId/tasks/:id` with `If-Match: "3"`.
2. The API checks the session, the role, and writes the task + an outbox row in ONE transaction.
3. The worker relay reads the outbox, enqueues BullMQ jobs and publishes to Redis.
4. Every API instance receives the Redis message and writes it to its open SSE streams.
5. Each browser invalidates the affected TanStack Query cache and refetches.

## Quick start (no Docker needed)

Requirements: Node 24, pnpm 11, `redis-server` on the PATH.

```bash
pnpm install
cp .env.example .env
pnpm dev          # Redis :6393, PGlite server :5570, API :3700, worker, web :5700
pnpm seed         # second terminal: demo org + users, prints the demo password
open http://localhost:5700   # log in as owner@example.com
```

`pnpm dev` starts Redis with `scripts/dev-redis.sh` (or run `docker run -d -p 6393:6379 redis:7`).
Stop it later with `pnpm redis:stop`.

## Scripts

| Command                        | What it does                                                                     |
| ------------------------------ | -------------------------------------------------------------------------------- |
| `pnpm dev`                     | Redis + dev database + API + worker + web, with reload                           |
| `pnpm test`                    | Unit and integration tests in every package (Vitest, PGlite, Redis on 6394/6395) |
| `pnpm typecheck`               | `tsc --noEmit` in every package (TypeScript 7)                                   |
| `pnpm lint`                    | oxlint                                                                           |
| `pnpm format` / `format:check` | Prettier                                                                         |
| `pnpm build`                   | Production build of the web app (API and worker run `.ts` directly on Node 24)   |
| `pnpm e2e`                     | Build, start a separate stack, run Playwright (Chromium)                         |
| `pnpm load`                    | autocannon smoke test against a running API (`pnpm dev` + `pnpm seed` first)     |
| `pnpm seed`                    | Demo org and users                                                               |

## Ports

| Port       | Service                                         |
| ---------- | ----------------------------------------------- |
| 3700       | API (dev)                                       |
| 3702       | API (e2e)                                       |
| 3704–3706  | API instances inside the realtime test          |
| 5570       | PGlite wire-protocol server (dev)               |
| 5571, 5573 | PGlite server (db test, e2e)                    |
| 5700       | Web dev server                                  |
| 5702       | Web preview (e2e)                               |
| 6393       | Redis (dev, e2e)                                |
| 6394, 6395 | Redis started by the API and worker test suites |

## Layout

```text
apps/api          Fastify API (modules: auth, orgs, projects, tasks, attachments, events, realtime)
apps/worker       outbox relay + BullMQ processor (mail, attachment hashing)
apps/web          React 19 + Vite single-page app
packages/contracts zod schemas, types and the RBAC table shared by API and web
packages/db       Drizzle schema, SQL migrations, DB client, RLS helper, dev PGlite server
e2e               Playwright tests
docs/adr          architecture decision records
docs/runbook.md   how to operate and debug the system
```

## Real PostgreSQL instead of PGlite

Set `DATABASE_URL=postgres://user:pass@host:5432/taskflow`. The same code and migrations run.
The migration user needs the right to `CREATE ROLE` once (for the `taskflow_app` RLS role).
See [ADR 0007](docs/adr/0007-pglite-for-dev-and-tests.md).

## Docker

`apps/*/Dockerfile` and `docker-compose.yml` are written but **not run on this machine**
(no Docker there). `FILES_SIGNING_SECRET=<32+ chars> docker compose up --build`, then open
http://localhost:8080.

## Operations

See [docs/runbook.md](docs/runbook.md): health checks, metrics, tracing, common incidents.
