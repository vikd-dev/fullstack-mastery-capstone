import { render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, createMemoryRouter, type RouteObject } from 'react-router';
import { vi } from 'vitest';

export function renderRoutes(routes: RouteObject[], url: string, client?: QueryClient) {
  const queryClient =
    client ??
    new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  const router = createMemoryRouter(routes, { initialEntries: [url] });
  const view = render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { ...view, router, queryClient };
}

export function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  const type = status >= 400 ? 'application/problem+json' : 'application/json';
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': type, ...headers },
  });
}

type Handler = (req: {
  url: string;
  method: string;
  headers: Headers;
  body: unknown;
}) => Response | Promise<Response>;

// A tiny fake server: "GET /api/auth/me" -> handler. Unknown routes fail the test loudly.
export function mockFetch(routes: Record<string, Handler>) {
  const calls: { method: string; url: string; headers: Headers; body: unknown }[] = [];
  const fn = vi.fn<typeof fetch>(async (input, init = {}) => {
    const url = String(input);
    const method = init.method ?? 'GET';
    const path = url.split('?')[0]!;
    const headers = new Headers(init.headers);
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
    calls.push({ method, url, headers, body });
    const handler = routes[`${method} ${path}`];
    if (!handler) throw new Error(`No mock for ${method} ${path}`);
    return handler({ url, method, headers, body });
  });
  vi.stubGlobal('fetch', fn);
  return { fn, calls };
}

// jsdom has no EventSource. This fake lets a test push server events.
export class FakeEventSource {
  static instances: FakeEventSource[] = [];
  readonly url: string;
  private listeners = new Map<string, ((e: MessageEvent<string>) => void)[]>();
  closed = false;

  constructor(url: string) {
    this.url = url;
    FakeEventSource.instances.push(this);
  }
  addEventListener(type: string, fn: (e: MessageEvent<string>) => void) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), fn]);
  }
  emit(type: string, data: unknown) {
    for (const fn of this.listeners.get(type) ?? []) {
      fn(new MessageEvent(type, { data: JSON.stringify(data) }));
    }
  }
  close() {
    this.closed = true;
  }
}

export const ORG = '01900000-0000-7000-8000-00000000000a';
export const PROJECT = '01900000-0000-7000-8000-00000000000b';
export const USER = '01900000-0000-7000-8000-00000000000c';

export const me = {
  user: { id: USER, email: 'ann@example.com', name: 'Ann' },
  memberships: [{ orgId: ORG, orgName: 'Ann Co', role: 'owner' }],
};

export function task(id: string, title: string, status = 'todo', version = 1) {
  return {
    id,
    orgId: ORG,
    projectId: PROJECT,
    title,
    description: '',
    status,
    priority: 'medium',
    assigneeId: null,
    dueDate: null,
    version,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}
