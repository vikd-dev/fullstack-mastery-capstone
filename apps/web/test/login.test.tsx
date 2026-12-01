import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { LoginPage } from '../src/pages/LoginPage.tsx';
import { json, me, mockFetch, renderRoutes } from './utils.tsx';

const routes = [
  { path: '/login', element: <LoginPage /> },
  { path: '/', element: <p>HOME</p> },
];

const anonymous = () => json({ type: 'about:blank', title: 'Unauthorized', status: 401 }, 401);

describe('LoginPage', () => {
  it('shows zod validation errors from the shared contract, linked to the inputs', async () => {
    mockFetch({ 'GET /api/auth/me': anonymous });
    renderRoutes(routes, '/login');
    await userEvent.click(await screen.findByRole('button', { name: 'Log in' }));

    const email = screen.getByLabelText('Email');
    expect(email).toHaveAttribute('aria-invalid', 'true');
    expect(email).toHaveAccessibleDescription(/email/i);
  });

  it('posts the lower-cased email and goes home on success', async () => {
    const { calls } = mockFetch({
      'GET /api/auth/me': anonymous,
      'POST /api/auth/login': () => json(me),
    });
    renderRoutes(routes, '/login');
    await userEvent.type(await screen.findByLabelText('Email'), 'Ann@Example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'correct horse battery');
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }));

    expect(await screen.findByText('HOME')).toBeInTheDocument();
    const login = calls.find((c) => c.method === 'POST');
    expect(login?.body).toEqual({ email: 'ann@example.com', password: 'correct horse battery' });
  });

  it('shows the problem detail from the API', async () => {
    mockFetch({
      'GET /api/auth/me': anonymous,
      'POST /api/auth/login': () =>
        json(
          { type: 'x', title: 'Unauthorized', status: 401, detail: 'Email or password is wrong.' },
          401,
        ),
    });
    renderRoutes(routes, '/login');
    await userEvent.type(await screen.findByLabelText('Email'), 'ann@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'nope');
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Email or password is wrong.');
  });
});
