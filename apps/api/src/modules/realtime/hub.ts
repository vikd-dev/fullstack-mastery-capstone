import type { Redis } from 'ioredis';
import { DomainEventSchema, ORG_CHANNEL_PREFIX, type DomainEvent } from '@taskflow/contracts';
import type { FastifyBaseLogger } from 'fastify';

type Listener = (event: DomainEvent) => void;

// One Redis subscriber connection per API process, not one per browser tab.
// Redis sends every org event to every API instance (PSUBSCRIBE taskflow:org:*).
// Each instance then fans the event out to ITS OWN open SSE connections.
export class RealtimeHub {
  private readonly listeners = new Map<string, Set<Listener>>();
  private readonly sub: Redis;
  private readonly log: FastifyBaseLogger;

  constructor(subscriber: Redis, log: FastifyBaseLogger) {
    this.sub = subscriber;
    this.log = log;
  }

  async start(): Promise<void> {
    this.sub.on('pmessage', (_pattern: string, channel: string, message: string) => {
      const orgId = channel.slice(ORG_CHANNEL_PREFIX.length);
      const set = this.listeners.get(orgId);
      if (!set || set.size === 0) return;
      const parsed = DomainEventSchema.safeParse(JSON.parse(message));
      if (!parsed.success) {
        this.log.warn({ channel }, 'dropped an invalid realtime message');
        return;
      }
      for (const listener of set) listener(parsed.data);
    });
    // A subscribed connection can only (p)subscribe; that is why it is a separate client.
    await this.sub.psubscribe(`${ORG_CHANNEL_PREFIX}*`);
  }

  subscribe(orgId: string, listener: Listener): () => void {
    let set = this.listeners.get(orgId);
    if (!set) {
      set = new Set();
      this.listeners.set(orgId, set);
    }
    set.add(listener);
    return () => {
      set.delete(listener);
      if (set.size === 0) this.listeners.delete(orgId);
    };
  }

  connectionCount(): number {
    let n = 0;
    for (const set of this.listeners.values()) n += set.size;
    return n;
  }

  async stop(): Promise<void> {
    await this.sub.quit();
  }
}
