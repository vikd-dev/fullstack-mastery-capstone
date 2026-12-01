import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { DomainEventSchema, type DomainEventType } from '@taskflow/contracts';
import { API_BASE } from '../lib/api.ts';

const TYPES: DomainEventType[] = [
  'task.created',
  'task.updated',
  'task.deleted',
  'comment.created',
  'attachment.uploaded',
  'attachment.ready',
];

export type LiveStatus = 'connecting' | 'live' | 'offline';

// Open one EventSource per org. Each event invalidates the queries it affects;
// TanStack Query then refetches only what is on screen.
// We refetch instead of patching the cache from the event: simpler, and the server
// stays the single source of truth (permissions, computed fields).
export function useLiveUpdates(orgId: string | undefined): LiveStatus {
  const qc = useQueryClient();
  const [status, setStatus] = useState<LiveStatus>('connecting');

  useEffect(() => {
    if (!orgId) return;
    const source = new EventSource(`${API_BASE}/orgs/${orgId}/events`);
    source.addEventListener('ready', () => {
      setStatus('live');
      // We may have missed events while disconnected: refresh everything for this org.
      void qc.invalidateQueries({
        predicate: (q) => Array.isArray(q.queryKey) && q.queryKey[1] === orgId,
      });
    });
    source.addEventListener('error', () => setStatus('offline')); // EventSource reconnects by itself

    const onEvent = (msg: MessageEvent<string>) => {
      const parsed = DomainEventSchema.safeParse(JSON.parse(msg.data));
      if (!parsed.success) return;
      const e = parsed.data;
      switch (e.type) {
        case 'task.created':
        case 'task.updated':
          void qc.invalidateQueries({ queryKey: ['tasks', orgId, e.data.task.projectId] });
          void qc.invalidateQueries({ queryKey: ['task', orgId, e.data.task.id] });
          break;
        case 'task.deleted':
          void qc.invalidateQueries({ queryKey: ['tasks', orgId, e.data.projectId] });
          break;
        case 'comment.created':
          void qc.invalidateQueries({ queryKey: ['comments', orgId, e.data.comment.taskId] });
          break;
        default:
          void qc.invalidateQueries({ queryKey: ['attachments', orgId] });
      }
      void qc.invalidateQueries({ queryKey: ['activity', orgId] });
    };
    for (const t of TYPES) source.addEventListener(t, onEvent);
    return () => source.close();
  }, [orgId, qc]);

  return status;
}
