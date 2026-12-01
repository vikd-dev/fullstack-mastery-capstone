import { ApiError } from '../lib/api.ts';

export function FormError({ error }: { error: unknown }) {
  if (!error) return null;
  const message =
    error instanceof ApiError ? (error.problem.detail ?? error.problem.title) : 'Network error';
  return (
    <p role="alert" className="form-error">
      {message}
    </p>
  );
}
