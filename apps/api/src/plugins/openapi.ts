import fp from 'fastify-plugin';
import type { FastifyInstance } from 'fastify';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import { jsonSchemaTransform } from 'fastify-type-provider-zod';

// The OpenAPI document is generated from the same zod schemas that validate requests.
// It cannot drift from the code. JSON at /docs/json, UI at /docs.
export const openapiPlugin = fp(async (app: FastifyInstance) => {
  await app.register(swagger, {
    openapi: {
      info: { title: 'TaskFlow API', version: '1.0.0' },
      tags: [
        { name: 'auth' },
        { name: 'orgs' },
        { name: 'projects' },
        { name: 'tasks' },
        { name: 'comments' },
        { name: 'activity' },
        { name: 'attachments' },
        { name: 'realtime' },
      ],
    },
    transform: jsonSchemaTransform,
  });
  await app.register(swaggerUi, { routePrefix: '/docs' });
});
