import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { ErrorBoundary } from '../src/components/ErrorBoundary.tsx';

let shouldThrow = true;
function Fragile() {
  const [n] = useState(1);
  if (shouldThrow) throw new Error('kaboom');
  return <p>works {n}</p>;
}

describe('ErrorBoundary', () => {
  it('shows a fallback with the error and recovers on "Try again"', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <ErrorBoundary>
        <Fragile />
      </ErrorBoundary>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('kaboom');
    shouldThrow = false;
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.getByText('works 1')).toBeInTheDocument();
  });
});
