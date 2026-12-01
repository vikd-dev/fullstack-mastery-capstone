# ADR 0003: Server-side sessions in PostgreSQL, not JWT

- Status: accepted
- Date: week 3

## Context

The browser app needs to stay logged in. Options: a JWT (in a cookie or in localStorage), or an opaque session token in an HttpOnly cookie with state on the server.

## Decision

Opaque random token (256 bits) in an `HttpOnly; SameSite=Lax` cookie. The `sessions` table stores only `sha256(token)`, the user, and the expiry. Rotate the token every 15 minutes of use, with a 30-second grace period for parallel requests.

## Reasons

- Instant revocation: logout, "log out everywhere" and banning a user delete rows. A JWT stays valid until it expires.
- No token in JavaScript-readable storage, so XSS cannot steal it.
- One database lookup per request is cheap at our scale (indexed primary key). We can add a Redis cache later.
- A database leak does not leak usable tokens (only hashes).

## Consequences

- Every API instance needs the database (it already does).
- For third-party API clients or service-to-service calls we would add OAuth access tokens later; this ADR is for the first-party browser app.
