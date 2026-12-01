# TaskFlow

A multi-tenant task-management SaaS, built in six weekly stages.
Each stage is one git commit with a tag (`week-1` … `week-6`).

```bash
git checkout week-1   # see the app at the end of week 1
pnpm install
pnpm typecheck && pnpm test
```

Stage 1 (week-1): monorepo, config, logging, error handling, health check, graceful shutdown.

Stage 2 (week-2): Drizzle schema and migrations, repositories, services, REST endpoints for
projects, tasks and comments, cursor pagination, ETag/If-Match, Idempotency-Key, OpenAPI at `/docs`.

```bash
pnpm --filter @taskflow/api seed   # demo org and users
pnpm dev                            # API on http://127.0.0.1:3700, docs at /docs
```

Stage 3 (week-3): signup/login with argon2id, server-side sessions (HttpOnly cookie, rotation),
CSRF Origin check, RBAC, tenant isolation (repositories + PostgreSQL row-level security),
Redis-backed login rate limit, helmet, CORS.

```bash
pnpm redis      # starts redis-server on port 6393 (or: docker run -d -p 6393:6379 redis:7)
pnpm seed       # demo users owner@example.com ... and the demo password
pnpm dev
```

Stage 4 (week-4): transactional outbox, worker (outbox relay, BullMQ jobs: notification mails to
`.data/mailbox/`, attachment hashing), activity feed, SSE live updates through Redis pub/sub
(works across API instances), streamed file uploads with signed download URLs.
`packages/db` now holds the schema, migrations and a dev PGlite server shared by API and worker.

```bash
pnpm dev        # Redis (6393) + PGlite server (5570) + API (3700) + worker
pnpm seed       # in a second terminal, while pnpm dev runs
```

Stage 5 (week-5): React 19 web app (Vite, TanStack Query, React Router, react-hook-form with the
shared zod contracts): login, signup, org switcher, projects, board with optimistic moves and
rollback on 412, task detail with comments, live updates over SSE, error boundary.

```bash
pnpm dev        # also starts the web app on http://localhost:5700 (proxy /api -> :3700)
```
