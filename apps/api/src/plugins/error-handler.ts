import { STATUS_CODES } from 'node:http';
import fp from 'fastify-plugin';
import type { FastifyError, FastifyInstance } from 'fastify';
import {
  hasZodFastifySchemaValidationErrors,
  isResponseSerializationError,
} from 'fastify-type-provider-zod';
import type { Problem } from '@taskflow/contracts';
import { AppError } from '../lib/errors.ts';

const PROBLEM = 'application/problem+json';

// fastify-plugin removes encapsulation, so the handler applies to every route.
export const errorHandlerPlugin = fp(async (app: FastifyInstance) => {
  app.setErrorHandler((err: FastifyError, req, reply) => {
    const base = { instance: req.url, requestId: req.id };

    if (hasZodFastifySchemaValidationErrors(err)) {
      const problem: Problem = {
        type: 'https://taskflow.example.com/problems/validation',
        title: 'Validation Failed',
        status: 400,
        detail: 'The request does not match the schema.',
        errors: err.validation.map((v) => ({
          path: `${err.validationContext ?? 'request'}${v.instancePath}`,
          message: v.message ?? 'invalid',
        })),
        ...base,
      };
      return reply.code(400).type(PROBLEM).send(problem);
    }

    if (err instanceof AppError) {
      const problem: Problem = {
        type: err.type,
        title: err.title,
        status: err.status,
        ...(err.detail ? { detail: err.detail } : {}),
        ...base,
      };
      return reply.code(err.status).type(PROBLEM).send(problem);
    }

    if (isResponseSerializationError(err)) {
      req.log.error({ err }, 'response does not match its schema');
    }

    // Errors from Fastify itself (bad JSON, body too large, rate limit) carry a 4xx statusCode.
    const status = err.statusCode && err.statusCode < 500 ? err.statusCode : 500;
    if (status >= 500) req.log.error({ err }, 'unhandled error');
    const problem: Problem = {
      type: 'about:blank',
      title: STATUS_CODES[status] ?? 'Error', // 429 -> "Too Many Requests"
      status,
      // Never leak internal messages for 5xx. They can contain SQL or secrets.
      ...(status < 500 ? { detail: err.message } : {}),
      ...base,
    };
    return reply.code(status).type(PROBLEM).send(problem);
  });

  app.setNotFoundHandler((req, reply) => {
    const problem: Problem = {
      type: 'about:blank',
      title: 'Not Found',
      status: 404,
      detail: `Route ${req.method} ${req.url} does not exist.`,
      instance: req.url,
      requestId: req.id,
    };
    return reply.code(404).type(PROBLEM).send(problem);
  });
});
