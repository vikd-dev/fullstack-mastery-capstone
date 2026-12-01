# ADR 0008: Monorepo with shared zod contracts

- Status: accepted
- Date: week 1 (used from week 2)

## Context

The API and the web app must agree on request and response shapes, enum values and permissions. Options: OpenAPI + code generation, tRPC, or a shared schema package.

## Decision

One pnpm workspace. `packages/contracts` holds zod schemas, inferred types, the domain event union and the RBAC table. The API validates with them (and generates OpenAPI from them); the web app uses the same schemas in react-hook-form and to parse responses.

## Reasons

- One change, one pull request, one type error in every place that breaks.
- Runtime validation on both sides, not only types: a wrong response fails at the edge with a clear error.
- REST stays REST: other clients can use the generated OpenAPI document.

## Consequences

- The contracts package must stay browser-safe (no Node APIs, no database code).
- Packages export `.ts` source (Node 24 type stripping, Vite). Node does not strip types inside `node_modules`, so Docker images keep the workspace layout (see the API Dockerfile).
- Breaking contract changes need the expand/contract pattern when web and API deploy separately.
