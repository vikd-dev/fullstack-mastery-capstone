# ADR 0001: Fastify as the HTTP framework

- Status: accepted
- Date: week 1

## Context

We need an HTTP framework for a JSON API in Node.js 24 with TypeScript. The candidates: Express 5, Fastify 5, Hono, NestJS.

## Decision

Use Fastify 5.

## Reasons

- Schema-first routes. With `fastify-type-provider-zod`, one zod schema validates the request, types the handler, serializes the response and generates OpenAPI.
- Encapsulated plugins give a clear module system (`register`, `fastify-plugin`) without a DI framework.
- Built-in pino logging with a request id, `inject()` for fast tests without a network port, and `close()` hooks for graceful shutdown.
- It is fast, but speed was not the main reason: the database is our bottleneck.

## Consequences

- The team must learn the plugin encapsulation rules (when to use `fastify-plugin`).
- Fewer tutorials than Express. NestJS would give more structure, but with decorators and a heavier runtime.
