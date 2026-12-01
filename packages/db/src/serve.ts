import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { startPgServer } from './pg-server.ts';

// Dev database server: PGlite (real PostgreSQL in WebAssembly) with data in <repo>/.data/pglite,
// reachable with any PostgreSQL client at postgres://postgres:postgres@127.0.0.1:5570/postgres.
// Both the API and the worker connect here, so they share one database.
// With Docker you would run "docker run -p 5432:5432 postgres:17" instead.
const dataDir =
  process.env.PGLITE_DIR ?? fileURLToPath(new URL('../../../.data/pglite', import.meta.url));
const port = Number(process.env.PGLITE_PORT ?? 5570);

// PGLITE_DIR=memory -> keep everything in RAM (end-to-end tests start from an empty database).
const inMemory = dataDir === 'memory';
if (!inMemory) mkdirSync(dataDir, { recursive: true });
const db = inMemory ? new PGlite() : new PGlite(dataDir);
const server = await startPgServer(db, { port });
process.stdout.write(
  `PGlite server: postgres://postgres:postgres@127.0.0.1:${server.port}/postgres\n` +
    `Data folder:   ${dataDir}\n`,
);

async function shutdown(): Promise<void> {
  await server.stop();
  await db.close(); // flushes data to disk
  process.exit(0);
}
process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());
