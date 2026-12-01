# ADR 0002: Drizzle ORM and SQL migrations

- Status: accepted
- Date: week 2

## Context

We need typed database access to PostgreSQL, migrations, and a way to run the same code on PGlite in tests. Candidates: raw `pg`, Kysely, Drizzle, Prisma.

## Decision

Use Drizzle ORM 0.45 with `drizzle-kit generate` for SQL migration files.

## Reasons

- The schema is TypeScript; query results are typed without code generation at runtime.
- The query builder is close to SQL. A developer who knows SQL can read every query.
- It has drivers for both `node-postgres` and PGlite, behind one `PgDatabase` type.
- Migrations are plain SQL files that we commit and review. We can hand-write SQL (RLS policies, roles) in "custom" migrations.

## Consequences

- No lazy loading or identity map: we write explicit queries (good for N+1 awareness).
- Prisma has a bigger ecosystem, but its engine and generated client add weight, and raw SQL features (RLS, `FOR UPDATE SKIP LOCKED`) are harder to reach.
