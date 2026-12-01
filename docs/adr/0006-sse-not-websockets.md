# ADR 0006: Server-Sent Events for live updates, not WebSockets

- Status: accepted
- Date: week 4

## Context

Browsers must see task changes made by other users without reload. The data flows server → client. Client → server actions already use REST.

## Decision

Use Server-Sent Events (`GET /orgs/:orgId/events`, `text/event-stream`). Fan out across API instances with Redis pub/sub (one `PSUBSCRIBE` connection per instance).

## Reasons

- Plain HTTP: cookies, CORS, proxies, HTTP/2 multiplexing and our auth code work unchanged.
- `EventSource` reconnects by itself; the server sends `retry:`.
- One direction is all we need. WebSockets would add a second protocol, a custom auth handshake and our own reconnect logic.
- Events only trigger cache invalidation; the client refetches through the normal REST endpoints (permissions stay in one place).

## Consequences

- HTTP/1.1 allows about 6 connections per origin per browser; with HTTP/2 this limit goes away.
- Proxies must not buffer (`proxy_buffering off`, `X-Accel-Buffering: no`) and must allow long reads.
- For collaborative editing or presence with high message rates we would add WebSockets.
