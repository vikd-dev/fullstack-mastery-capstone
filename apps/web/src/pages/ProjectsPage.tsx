import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { ActivitySchema, CreateProjectSchema, can, pageOf } from '@taskflow/contracts';
import { Field } from '../components/Field.tsx';
import { FormError } from '../components/FormError.tsx';
import { useMe } from '../hooks/auth.ts';
import { useCreateProject, useProjects } from '../hooks/projects.ts';
import { api } from '../lib/api.ts';

export function ProjectsPage() {
  const { orgId = '' } = useParams();
  const me = useMe();
  const projects = useProjects(orgId);
  const create = useCreateProject(orgId);
  const activity = useQuery({
    queryKey: ['activity', orgId],
    queryFn: () => api.get(`/orgs/${orgId}/activity?limit=10`, pageOf(ActivitySchema)),
  });
  const { register, handleSubmit, reset, formState } = useForm({
    resolver: zodResolver(CreateProjectSchema),
  });
  const role = me.data?.memberships.find((m) => m.orgId === orgId)?.role;

  return (
    <div className="columns-2">
      <section aria-labelledby="projects-title">
        <h1 id="projects-title">Projects</h1>
        {projects.isPending && <p role="status">Loading projects…</p>}
        {projects.isError && <FormError error={projects.error} />}
        <ul className="project-list">
          {projects.data?.items.map((p) => (
            <li key={p.id}>
              <Link to={`/orgs/${orgId}/projects/${p.id}`}>{p.name}</Link>
              {p.description && <span className="muted"> — {p.description}</span>}
            </li>
          ))}
        </ul>
        {projects.data?.items.length === 0 && <p>No projects yet.</p>}

        {/* The UI hides what the role cannot do. The API still checks every request. */}
        {role && can(role, 'project:create') && (
          <form
            className="inline-form"
            aria-label="New project"
            noValidate
            onSubmit={handleSubmit(async (values) => {
              await create.mutateAsync(values).then(
                () => reset(),
                () => undefined,
              );
            })}
          >
            <Field label="New project name" {...register('name')} error={formState.errors.name} />
            <FormError error={create.error} />
            <button type="submit">Create project</button>
          </form>
        )}
      </section>
      <aside aria-labelledby="activity-title" className="panel">
        <h2 id="activity-title">Recent activity</h2>
        <ol className="activity">
          {activity.data?.items.map((a) => (
            <li key={a.id}>
              <time dateTime={a.createdAt}>{new Date(a.createdAt).toLocaleTimeString()}</time>{' '}
              {a.summary}
            </li>
          ))}
        </ol>
      </aside>
    </div>
  );
}
