# ADR 0007: PGlite for development and tests

- Status: accepted
- Date: week 2 (dev server: week 4)

## Context

The development machine has no Docker. Tests must run real PostgreSQL SQL (RLS, `SKIP LOCKED`, `jsonb`), not a mock and not SQLite.

## Decision

- Tests: in-process PGlite (`memory://`), one fresh database per test file, migrations applied.
- Dev and e2e: one PGlite process behind a small wire-protocol server (`packages/db/src/pg-server.ts`), so the API and the worker connect with the normal `pg` driver.
- Production: real PostgreSQL. Only `DATABASE_URL` changes.

## Why our own wire server

`@electric-sql/pglite-socket` 0.2.x multiplexes clients per protocol message. Two pools that send Parse/Bind/Execute at the same time mixed their unnamed statements ("portal does not exist"). Our server gives the single PGlite session to one client per Sync/Query batch and keeps it for that client while a transaction is open. A test with two concurrent pools proves it.

## Consequences

- PGlite is single-connection: no real parallelism, so it is not for load tests of the database.
- Some server features differ (extensions, replication). Run CI against real PostgreSQL too when the team has Docker in CI.
