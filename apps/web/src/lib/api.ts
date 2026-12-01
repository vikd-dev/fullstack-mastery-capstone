import type { z } from 'zod';
import { ProblemSchema, type Problem } from '@taskflow/contracts';

// Every API error becomes an ApiError with the parsed problem+json body.
export class ApiError extends Error {
  readonly status: number;
  readonly problem: Problem;

  constructor(problem: Problem) {
    super(problem.detail ?? problem.title);
    this.name = 'ApiError';
    this.status = problem.status;
    this.problem = problem;
  }
}

export const API_BASE = '/api';

interface RequestOptions {
  body?: unknown;
  ifMatch?: string;
  headers?: Record<string, string>;
}

async function request<S extends z.ZodType>(
  method: string,
  path: string,
  schema: S | null,
  opts: RequestOptions = {},
): Promise<z.output<S>> {
  const headers: Record<string, string> = { accept: 'application/json', ...opts.headers };
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  if (opts.ifMatch) headers['if-match'] = opts.ifMatch;

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    credentials: 'same-origin', // send the session cookie
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });

  if (!res.ok) {
    const json: unknown = await res.json().catch(() => null);
    const parsed = ProblemSchema.safeParse(json);
    throw new ApiError(
      parsed.success
        ? parsed.data
        : { type: 'about:blank', title: res.statusText, status: res.status },
    );
  }
  if (res.status === 204 || schema === null) return undefined as z.output<S>;
  // Validate at the edge: if the API and the web app disagree, fail here with a clear error.
  return schema.parse(await res.json());
}

export const api = {
  get: <S extends z.ZodType>(path: string, schema: S) => request('GET', path, schema),
  post: <S extends z.ZodType>(path: string, body: unknown, schema: S, opts: RequestOptions = {}) =>
    request('POST', path, schema, { ...opts, body }),
  // For endpoints that answer 204 No Content.
  postEmpty: (path: string) => request('POST', path, null, { body: {} }),
  patch: <S extends z.ZodType>(path: string, body: unknown, schema: S, opts: RequestOptions = {}) =>
    request('PATCH', path, schema, { ...opts, body }),
  delete: (path: string) => request('DELETE', path, null),
};
