import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const serverPath = fileURLToPath(new URL('../src/server.ts', import.meta.url));

describe('graceful shutdown', () => {
  it('closes the server and exits 0 on SIGTERM', async () => {
    const child = spawn(process.execPath, [serverPath], {
      env: {
        ...process.env,
        PORT: '3709',
        LOG_LEVEL: 'info',
        NODE_ENV: 'test',
        DATABASE_URL: 'memory://',
        REDIS_URL: 'redis://127.0.0.1:6394',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    child.stdout.on('data', (d: Buffer) => (out += d.toString()));
    child.stderr.on('data', (d: Buffer) => (out += d.toString()));

    // Wait until Fastify logs that it listens.
    await new Promise<void>((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`server did not start:\n${out}`)), 15_000);
      child.stdout.on('data', () => {
        if (out.includes('Server listening')) {
          clearTimeout(t);
          resolve();
        }
      });
    });

    const res = await fetch('http://127.0.0.1:3709/health/live');
    expect(res.status).toBe(200);

    child.kill('SIGTERM');
    const code = await new Promise<number | null>((resolve) => child.on('exit', resolve));
    expect(code).toBe(0);
    expect(out).toContain('shutdown complete');
  });
});
