import { useState, type DragEvent } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useParams } from 'react-router';
import {
  CreateTaskSchema,
  TASK_PRIORITIES,
  TASK_STATUSES,
  can,
  type Task,
  type TaskStatus,
} from '@taskflow/contracts';
import { Field } from '../components/Field.tsx';
import { FormError } from '../components/FormError.tsx';
import { useMe } from '../hooks/auth.ts';
import { useProject } from '../hooks/projects.ts';
import { isConflict, useCreateTask, useMoveTask, useProjectTasks } from '../hooks/tasks.ts';

export const STATUS_LABEL: Record<TaskStatus, string> = {
  todo: 'To do',
  in_progress: 'In progress',
  done: 'Done',
};

const NewTaskSchema = CreateTaskSchema.pick({ title: true, priority: true });

export function BoardPage() {
  const { orgId = '', projectId = '' } = useParams();
  const me = useMe();
  const project = useProject(orgId, projectId);
  const tasks = useProjectTasks(orgId, projectId);
  const move = useMoveTask(orgId, projectId);
  const create = useCreateTask(orgId, projectId);
  const [notice, setNotice] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState<TaskStatus | null>(null);
  const role = me.data?.memberships.find((m) => m.orgId === orgId)?.role;
  const canEdit = role ? can(role, 'task:update') : false;

  const { register, handleSubmit, reset, formState } = useForm({
    resolver: zodResolver(NewTaskSchema),
    defaultValues: { title: '', priority: 'medium' as const },
  });

  const all = tasks.data?.pages.flatMap((p) => p.items) ?? [];

  function moveTo(task: Task, status: TaskStatus) {
    if (task.status === status) return;
    setNotice(null);
    move.mutate(
      { task, status },
      {
        onError: (err) =>
          setNotice(
            isConflict(err)
              ? `"${task.title}" was changed by someone else. The board shows the latest version.`
              : `Could not move "${task.title}". Your change was undone.`,
          ),
      },
    );
  }

  function onDrop(e: DragEvent<HTMLElement>, status: TaskStatus) {
    e.preventDefault();
    setDragOver(null);
    const task = all.find((t) => t.id === e.dataTransfer.getData('text/plain'));
    if (task) moveTo(task, status);
  }

  return (
    <div>
      <p>
        <Link to={`/orgs/${orgId}/projects`}>← Projects</Link>
      </p>
      <h1>{project.data?.name ?? 'Board'}</h1>
      {/* role="status": screen readers announce the rollback message. */}
      <p role="status" aria-live="polite" className={notice ? 'notice' : 'visually-hidden'}>
        {notice}
      </p>

      {canEdit && (
        <form
          className="inline-form"
          aria-label="New task"
          noValidate
          onSubmit={handleSubmit(async (values) => {
            await create.mutateAsync(values).then(
              () => reset(),
              () => undefined,
            );
          })}
        >
          <Field label="New task title" {...register('title')} error={formState.errors.title} />
          <div className="field">
            <label htmlFor="new-task-priority">Priority</label>
            <select id="new-task-priority" {...register('priority')}>
              {TASK_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
          <FormError error={create.error} />
          <button type="submit">Add task</button>
        </form>
      )}

      {tasks.isPending && <p role="status">Loading tasks…</p>}
      {tasks.isError && <FormError error={tasks.error} />}

      {/* Drag and drop is a mouse shortcut. The status <select> on each card is the
          keyboard and screen-reader path, so the drag handlers on <section>/<li> are fine. */}
      <div className="board">
        {TASK_STATUSES.map((status) => {
          const items = all.filter((t) => t.status === status);
          return (
            <section
              key={status}
              aria-labelledby={`col-${status}`}
              className={`column ${dragOver === status ? 'drag-over' : ''}`}
              data-testid={`column-${status}`}
              onDragOver={(e) => {
                if (!canEdit) return;
                e.preventDefault();
                setDragOver(status);
              }}
              onDragLeave={() => setDragOver(null)}
              onDrop={(e) => onDrop(e, status)}
            >
              <h2 id={`col-${status}`}>
                {STATUS_LABEL[status]} <span className="count">{items.length}</span>
              </h2>
              <ul>
                {items.map((task) => (
                  <li
                    key={task.id}
                    className={`card priority-${task.priority}`}
                    draggable={canEdit}
                    onDragStart={(e) => e.dataTransfer.setData('text/plain', task.id)}
                  >
                    <Link to={`/orgs/${orgId}/tasks/${task.id}`}>{task.title}</Link>
                    {/* Drag and drop is mouse-only. The select is the keyboard and screen-reader path. */}
                    <select
                      aria-label={`Status of ${task.title}`}
                      value={task.status}
                      disabled={!canEdit}
                      onChange={(e) => moveTo(task, e.target.value as TaskStatus)}
                    >
                      {TASK_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {STATUS_LABEL[s]}
                        </option>
                      ))}
                    </select>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      {tasks.hasNextPage && (
        <button
          type="button"
          onClick={() => void tasks.fetchNextPage()}
          disabled={tasks.isFetchingNextPage}
        >
          {tasks.isFetchingNextPage ? 'Loading…' : 'Load more tasks'}
        </button>
      )}
    </div>
  );
}
