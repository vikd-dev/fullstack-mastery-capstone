# ADR 0005: Transactional outbox for events

- Status: accepted
- Date: week 4

## Context

When a task changes we must (a) send notification jobs and (b) push live updates. Writing to the database and then calling Redis is a "dual write": if the process crashes between the two, the event is lost, or it is sent for a change that rolled back.

## Decision

Services write the business row and an `outbox` row in the same PostgreSQL transaction. A relay in the worker polls unpublished rows with `FOR UPDATE SKIP LOCKED`, enqueues a BullMQ job (`jobId` = event id), publishes to Redis pub/sub, and marks the rows published.

## Reasons

- Atomic: an event exists if and only if the change committed.
- Delivery is at-least-once. Duplicates are handled by idempotent consumers (job id dedup, mail file created with `wx`).
- `SKIP LOCKED` lets several relays run without double work.

## Consequences

- Live updates have the relay's polling delay (100–200 ms). LISTEN/NOTIFY can wake the relay earlier.
- The outbox table grows; delete published rows after a few days (a scheduled job).
- Ordering is per relay batch. Consumers must not depend on a global order across orgs.
- If Kafka arrives later, the relay publishes to Kafka instead; the services do not change.
