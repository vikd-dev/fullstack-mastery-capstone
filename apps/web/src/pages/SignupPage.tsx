import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useNavigate } from 'react-router';
import { SignupSchema } from '@taskflow/contracts';
import { Field } from '../components/Field.tsx';
import { FormError } from '../components/FormError.tsx';
import { useSignup } from '../hooks/auth.ts';

export function SignupPage() {
  const signup = useSignup();
  const navigate = useNavigate();
  const { register, handleSubmit, formState } = useForm({ resolver: zodResolver(SignupSchema) });
  const e = formState.errors;

  return (
    <main className="auth">
      <h1>Create your TaskFlow account</h1>
      <form
        noValidate
        onSubmit={handleSubmit(async (values) => {
          await signup.mutateAsync(values).then(
            (me) => navigate(`/orgs/${me.memberships[0]?.orgId}/projects`),
            () => undefined,
          );
        })}
      >
        <Field label="Name" autoComplete="name" {...register('name')} error={e.name} />
        <Field
          label="Email"
          type="email"
          autoComplete="email"
          {...register('email')}
          error={e.email}
        />
        <Field
          label="Password"
          type="password"
          autoComplete="new-password"
          {...register('password')}
          error={e.password}
        />
        <Field label="Organization name" {...register('orgName')} error={e.orgName} />
        <FormError error={signup.error} />
        <button type="submit" disabled={formState.isSubmitting}>
          Sign up
        </button>
      </form>
      <p>
        Have an account? <Link to="/login">Log in</Link>
      </p>
    </main>
  );
}
