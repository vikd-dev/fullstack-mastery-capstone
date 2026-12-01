import type { CreateProjectSchema, PageQuery, Project } from '@taskflow/contracts';
import type { z } from 'zod';
import type { Db } from '../../db/client.ts';
import { decodeCursor, toPage } from '../../lib/cursor.ts';
import { notFound } from '../../lib/errors.ts';
import { uuidv7 } from '../../lib/ids.ts';
import { withTenant } from '../../db/tenant.ts';
import { projectRepo } from './repository.ts';

export function createProjectService(db: Db) {
  return {
    create(orgId: string, input: z.output<typeof CreateProjectSchema>): Promise<Project> {
      return withTenant(db, orgId, (tx) =>
        projectRepo.insert(tx, { id: uuidv7(), orgId, ...input }),
      );
    },

    async get(orgId: string, id: string): Promise<Project> {
      const p = await withTenant(db, orgId, (tx) => projectRepo.findById(tx, orgId, id));
      if (!p) throw notFound('Project not found.');
      return p;
    },

    async list(orgId: string, q: PageQuery) {
      const afterId = decodeCursor(q.cursor);
      const rows = await withTenant(db, orgId, (tx) =>
        projectRepo.list(tx, orgId, { afterId, limit: q.limit }),
      );
      return toPage(rows, q.limit);
    },
  };
}
export type ProjectService = ReturnType<typeof createProjectService>;
