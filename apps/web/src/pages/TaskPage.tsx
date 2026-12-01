import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { Link, useParams } from 'react-router';
import { AttachmentSchema, CreateCommentSchema, SignedUrlSchema } from '@taskflow/contracts';
import { FormError } from '../components/FormError.tsx';
import { useMembers } from '../hooks/projects.ts';
import { useAddComment, useComments, useTask } from '../hooks/tasks.ts';
import { api } from '../lib/api.ts';
import { STATUS_LABEL } from './BoardPage.tsx';

export function TaskPage() {
  const { orgId = '', taskId = '' } = useParams();
  const task = useTask(orgId, taskId);
  const comments = useComments(orgId, taskId);
  const members = useMembers(orgId);
  const addComment = useAddComment(orgId, taskId);
  const attachments = useQuery({
    queryKey: ['attachments', orgId, taskId],
    queryFn: () => api.get(`/orgs/${orgId}/tasks/${taskId}/attachments`, z.array(AttachmentSchema)),
  });
  const { register, handleSubmit, reset, formState } = useForm({
    resolver: zodResolver(CreateCommentSchema),
  });

  if (task.isPending) return <p role="status">Loading task…</p>;
  if (task.isError) return <FormError error={task.error} />;
  const t = task.data;
  const name = (id: string | null) => members.data?.find((m) => m.id === id)?.name ?? 'Unassigned';

  async function download(attachmentId: string) {
    const { url } = await api.get(
      `/orgs/${orgId}/attachments/${attachmentId}/download-url`,
      SignedUrlSchema,
    );
    window.location.assign(`/api${url}`);
  }

  return (
    <article aria-labelledby="task-title">
      <p>
        <Link to={`/orgs/${orgId}/projects/${t.projectId}`}>← Board</Link>
      </p>
      <h1 id="task-title">{t.title}</h1>
      <dl className="meta">
        <dt>Status</dt>
        <dd>{STATUS_LABEL[t.status]}</dd>
        <dt>Priority</dt>
        <dd>{t.priority}</dd>
        <dt>Assignee</dt>
        <dd>{name(t.assigneeId)}</dd>
        <dt>Due</dt>
        <dd>{t.dueDate ?? '—'}</dd>
        <dt>Version</dt>
        <dd>{t.version}</dd>
      </dl>
      {t.description && <p>{t.description}</p>}

      <section aria-labelledby="attachments-title">
        <h2 id="attachments-title">Attachments</h2>
        <ul>
          {attachments.data?.map((a) => (
            <li key={a.id}>
              {a.filename} ({a.sizeBytes} bytes, {a.status}){' '}
              <button type="button" onClick={() => void download(a.id)}>
                Download
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="comments-title">
        <h2 id="comments-title">Comments</h2>
        <ol className="comments">
          {comments.data?.items.map((c) => (
            <li key={c.id}>
              <strong>{name(c.authorId)}</strong>: {c.body}
            </li>
          ))}
        </ol>
        <form
          noValidate
          aria-label="Add comment"
          onSubmit={handleSubmit(async (values) => {
            await addComment.mutateAsync(values).then(
              () => reset(),
              () => undefined,
            );
          })}
        >
          <label htmlFor="comment-body">Comment</label>
          <textarea
            id="comment-body"
            rows={3}
            aria-invalid={formState.errors.body ? true : undefined}
            {...register('body')}
          />
          {formState.errors.body && (
            <p role="alert" className="field-error">
              {formState.errors.body.message}
            </p>
          )}
          <FormError error={addComment.error} />
          <button type="submit">Add comment</button>
        </form>
      </section>
    </article>
  );
}
