# TaskFlow

A multi-tenant task-management SaaS, built in six weekly stages.
Each stage is one git commit with a tag (`week-1` … `week-6`).

```bash
git checkout week-1   # see the app at the end of week 1
pnpm install
pnpm typecheck && pnpm test
```

Stage 1 (week-1): monorepo, config, logging, error handling, health check, graceful shutdown.
