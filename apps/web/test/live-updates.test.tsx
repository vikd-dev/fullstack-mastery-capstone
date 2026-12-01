import { act, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { useLiveUpdates } from '../src/hooks/live-updates.ts';
import { FakeEventSource, ORG, PROJECT, USER, task } from './utils.tsx';

function Probe() {
  return <p>status: {useLiveUpdates(ORG)}</p>;
}

describe('useLiveUpdates', () => {
  it('connects, reports "live", and invalidates the board on task.updated', async () => {
    FakeEventSource.instances = [];
    vi.stubGlobal('EventSource', FakeEventSource);
    const client = new QueryClient();
    const spy = vi.spyOn(client, 'invalidateQueries');
    const view = render(
      <QueryClientProvider client={client}>
        <Probe />
      </QueryClientProvider>,
    );
    const es = FakeEventSource.instances[0]!;
    expect(es.url).toBe(`/api/orgs/${ORG}/events`);

    act(() => es.emit('ready', { orgId: ORG }));
    expect(screen.getByText('status: live')).toBeInTheDocument();

    spy.mockClear();
    act(() =>
      es.emit('task.updated', {
        id: '01900000-0000-7000-8000-0000000000ff',
        type: 'task.updated',
        orgId: ORG,
        actorId: USER,
        occurredAt: '2026-01-01T00:00:00.000Z',
        data: {
          task: task('01900000-0000-7000-8000-000000000001', 'x'),
          changed: ['status'],
          previousAssigneeId: null,
        },
      }),
    );
    expect(spy).toHaveBeenCalledWith({ queryKey: ['tasks', ORG, PROJECT] });

    view.unmount();
    expect(es.closed).toBe(true);
  });
});
