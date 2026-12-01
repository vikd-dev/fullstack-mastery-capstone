import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AppLayout } from '../src/pages/AppLayout.tsx';
import { BoardPage } from '../src/pages/BoardPage.tsx';
import {
  FakeEventSource,
  ORG,
  PROJECT,
  json,
  me,
  mockFetch,
  renderRoutes,
  task,
} from './utils.tsx';

const routes = [
  {
    path: '/orgs/:orgId',
    element: <AppLayout />,
    children: [{ path: 'projects/:projectId', element: <BoardPage /> }],
  },
];
const url = `/orgs/${ORG}/projects/${PROJECT}`;
const T1 = '01900000-0000-7000-8000-000000000001';

function setup(patch: () => Promise<Response>) {
  vi.stubGlobal('EventSource', FakeEventSource);
  return mockFetch({
    'GET /api/auth/me': () => json(me),
    [`GET /api/orgs/${ORG}/projects/${PROJECT}`]: () =>
      json({
        id: PROJECT,
        orgId: ORG,
        name: 'Website',
        description: '',
        createdAt: '2026-01-01T00:00:00.000Z',
      }),
    [`GET /api/orgs/${ORG}/projects/${PROJECT}/tasks`]: () =>
      json({ items: [task(T1, 'Write copy')], nextCursor: null }),
    [`PATCH /api/orgs/${ORG}/tasks/${T1}`]: patch,
  });
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

describe('BoardPage', () => {
  it('renders one column per status', async () => {
    setup(async () => json({}));
    renderRoutes(routes, url);
    const todo = await screen.findByRole('region', { name: /To do/ });
    expect(await within(todo).findByText('Write copy')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: /In progress/ })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: /Done/ })).toBeInTheDocument();
  });

  it('moves the card at once (optimistic) and sends If-Match', async () => {
    const response = deferred<Response>();
    const { calls } = setup(() => response.promise);
    renderRoutes(routes, url);

    const select = await screen.findByRole('combobox', { name: 'Status of Write copy' });
    await userEvent.selectOptions(select, 'in_progress');

    // The server has not answered yet, but the card is already in the new column.
    const inProgress = screen.getByRole('region', { name: /In progress/ });
    expect(within(inProgress).getByText('Write copy')).toBeInTheDocument();
    const patch = calls.find((c) => c.method === 'PATCH')!;
    expect(patch.headers.get('if-match')).toBe('"1"');
    expect(patch.body).toEqual({ status: 'in_progress' });

    response.resolve(json(task(T1, 'Write copy', 'in_progress', 2)));
  });

  it('rolls back and explains when the server answers 412', async () => {
    setup(async () =>
      json({ type: 'x', title: 'Precondition Failed', status: 412, detail: 'changed' }, 412),
    );
    renderRoutes(routes, url);

    const select = await screen.findByRole('combobox', { name: 'Status of Write copy' });
    await userEvent.selectOptions(select, 'done');

    await waitFor(() => {
      const todo = screen.getByRole('region', { name: /To do/ });
      expect(within(todo).getByText('Write copy')).toBeInTheDocument();
    });
    expect(screen.getByText(/was changed by someone else/)).toBeInTheDocument();
  });
});
