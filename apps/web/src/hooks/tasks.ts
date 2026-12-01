import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query';
import {
  CommentSchema,
  TaskSchema,
  etagOf,
  pageOf,
  type CreateCommentInput,
  type CreateTaskInput,
  type Page,
  type Task,
  type TaskStatus,
} from '@taskflow/contracts';
import { ApiError, api } from '../lib/api.ts';

export const tasksKey = (orgId: string, projectId: string) => ['tasks', orgId, projectId] as const;
export const taskKey = (orgId: string, taskId: string) => ['task', orgId, taskId] as const;
export const commentsKey = (orgId: string, taskId: string) => ['comments', orgId, taskId] as const;

type TaskPages = InfiniteData<Page<Task>, string | null>;

export const PAGE_SIZE = 50;

// Infinite list: each page asks for the next cursor. "Load more" calls fetchNextPage().
export function useProjectTasks(orgId: string, projectId: string) {
  return useInfiniteQuery({
    queryKey: tasksKey(orgId, projectId),
    queryFn: ({ pageParam }) =>
      api.get(
        `/orgs/${orgId}/projects/${projectId}/tasks?limit=${PAGE_SIZE}${pageParam ? `&cursor=${pageParam}` : ''}`,
        pageOf(TaskSchema),
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });
}

function mapTasks(data: TaskPages | undefined, fn: (t: Task) => Task): TaskPages | undefined {
  if (!data) return data;
  return { ...data, pages: data.pages.map((p) => ({ ...p, items: p.items.map(fn) })) };
}

export function useCreateTask(orgId: string, projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateTaskInput) =>
      api.post(`/orgs/${orgId}/projects/${projectId}/tasks`, input, TaskSchema, {
        // One key per submit. A network retry of the same submit cannot create two tasks.
        headers: { 'idempotency-key': crypto.randomUUID() },
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: tasksKey(orgId, projectId) }),
  });
}

// Optimistic status change:
// 1. onMutate: stop in-flight refetches, keep a snapshot, move the card at once.
// 2. mutationFn: PATCH with If-Match = the version the user saw.
// 3. onError: put the snapshot back. A 412 means someone else changed the task first.
// 4. onSettled: refetch, so the cache ends equal to the server.
export function useMoveTask(orgId: string, projectId: string) {
  const qc = useQueryClient();
  const key = tasksKey(orgId, projectId);
  return useMutation({
    mutationFn: ({ task, status }: { task: Task; status: TaskStatus }) =>
      api.patch(`/orgs/${orgId}/tasks/${task.id}`, { status }, TaskSchema, {
        ifMatch: etagOf(task.version),
      }),
    onMutate: async ({ task, status }) => {
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<TaskPages>(key);
      qc.setQueryData<TaskPages>(key, (old) =>
        mapTasks(old, (t) => (t.id === task.id ? { ...t, status } : t)),
      );
      return { previous };
    },
    onError: (_err, _vars, onMutateResult) => {
      if (onMutateResult?.previous) qc.setQueryData(key, onMutateResult.previous);
    },
    onSuccess: (updated) => {
      qc.setQueryData<TaskPages>(key, (old) =>
        mapTasks(old, (t) => (t.id === updated.id ? updated : t)),
      );
      qc.setQueryData(taskKey(orgId, updated.id), updated);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  });
}

export function isConflict(err: unknown): boolean {
  return err instanceof ApiError && err.status === 412;
}

export function useTask(orgId: string, taskId: string) {
  return useQuery({
    queryKey: taskKey(orgId, taskId),
    queryFn: () => api.get(`/orgs/${orgId}/tasks/${taskId}`, TaskSchema),
  });
}

export function useComments(orgId: string, taskId: string) {
  return useQuery({
    queryKey: commentsKey(orgId, taskId),
    queryFn: () =>
      api.get(`/orgs/${orgId}/tasks/${taskId}/comments?limit=100`, pageOf(CommentSchema)),
  });
}

export function useAddComment(orgId: string, taskId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateCommentInput) =>
      api.post(`/orgs/${orgId}/tasks/${taskId}/comments`, input, CommentSchema),
    onSuccess: () => qc.invalidateQueries({ queryKey: commentsKey(orgId, taskId) }),
  });
}
