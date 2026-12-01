import { PGlite } from '@electric-sql/pglite';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startPgServer, type PgServer } from '../src/pg-server.ts';

const PORT = 5571;
let db: PGlite;
let server: PgServer;

beforeAll(async () => {
  db = new PGlite();
  server = await startPgServer(db, { port: PORT });
});
afterAll(async () => {
  await server.stop();
  await db.close();
});

const url = `postgres://postgres:postgres@127.0.0.1:${PORT}/postgres`;

describe('PGlite wire-protocol server', () => {
  it('serves two concurrent pg pools without mixing statements or transactions', async () => {
    const a = new Pool({ connectionString: url, max: 4 });
    const b = new Pool({ connectionString: url, max: 4 });
    await a.query('create table t (id int primary key)');
    let wrong = 0;
    const work = async (pool: Pool, base: number) => {
      for (let i = 0; i < 60; i++) {
        const n = base + i;
        const r = await pool.query<{ n: number; s: string }>('select $1::int as n, $2::text as s', [
          n,
          `x${n}`,
        ]);
        if (r.rows[0]?.n !== n || r.rows[0]?.s !== `x${n}`) wrong++;
        if (i % 6 === 0) {
          const c = await pool.connect();
          try {
            await c.query('begin');
            await c.query('insert into t values ($1)', [n]);
            await c.query("select set_config('app.x', $1, true)", [String(n)]);
            const r2 = await c.query<{ x: string }>("select current_setting('app.x') as x");
            if (r2.rows[0]?.x !== String(n)) wrong++;
            await c.query('commit');
          } finally {
            c.release();
          }
        }
      }
    };
    await Promise.all([work(a, 0), work(a, 1000), work(b, 2000), work(b, 3000)]);
    const count = await a.query<{ c: string }>('select count(*)::text as c from t');
    await a.end();
    await b.end();
    expect(wrong).toBe(0);
    expect(count.rows[0]?.c).toBe('40');
  });

  it('rolls back a transaction when the client disconnects', async () => {
    const pool = new Pool({ connectionString: url, max: 1 });
    await pool.query('create table r (id int)');
    const c = await pool.connect();
    await c.query('begin');
    await c.query('insert into r values (1)');
    c.release(true); // destroy the connection in the middle of the transaction
    const other = new Pool({ connectionString: url, max: 1 });
    const res = await other.query<{ c: string }>('select count(*)::text as c from r');
    expect(res.rows[0]?.c).toBe('0');
    await other.end();
    await pool.end();
  });
});
