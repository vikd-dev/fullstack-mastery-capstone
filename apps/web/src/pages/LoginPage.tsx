import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, Navigate, useNavigate } from 'react-router';
import { LoginSchema } from '@taskflow/contracts';
import { Field } from '../components/Field.tsx';
import { FormError } from '../components/FormError.tsx';
import { useLogin, useMe } from '../hooks/auth.ts';

export function LoginPage() {
  const me = useMe();
  const login = useLogin();
  const navigate = useNavigate();
  // The SAME zod schema validates here and in the API (packages/contracts).
  const { register, handleSubmit, formState } = useForm({ resolver: zodResolver(LoginSchema) });

  if (me.data) return <Navigate to="/" replace />;

  return (
    <main className="auth">
      <h1>Log in to TaskFlow</h1>
      <form
        noValidate
        onSubmit={handleSubmit(async (values) => {
          await login.mutateAsync(values).then(
            () => navigate('/'),
            () => undefined, // the error is shown by <FormError>
          );
        })}
      >
        <Field
          label="Email"
          type="email"
          autoComplete="email"
          {...register('email')}
          error={formState.errors.email}
        />
        <Field
          label="Password"
          type="password"
          autoComplete="current-password"
          {...register('password')}
          error={formState.errors.password}
        />
        <FormError error={login.error} />
        <button type="submit" disabled={formState.isSubmitting}>
          {formState.isSubmitting ? 'Logging in…' : 'Log in'}
        </button>
      </form>
      <p>
        No account? <Link to="/signup">Sign up</Link>
      </p>
    </main>
  );
}
