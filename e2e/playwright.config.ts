import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

// Ports for the e2e stack (separate from `pnpm dev`, so both can run at once).
const DB_PORT = 5573;
const API_PORT = 3702;
const WEB_PORT = 5702;
const REDIS_PORT = 6393;
const WEB_URL = `http://localhost:${WEB_PORT}`;
const data = mkdtempSync(join(tmpdir(), 'taskflow-e2e-'));

const backendEnv = {
  NODE_ENV: 'test',
  LOG_LEVEL: 'warn',
  DATABASE_URL: `postgres://postgres:postgres@127.0.0.1:${DB_PORT}/postgres`,
  REDIS_URL: `redis://127.0.0.1:${REDIS_PORT}`,
  FILES_DIR: join(data, 'files'),
  MAILBOX_DIR: join(data, 'mailbox'),
  QUEUE_NAME: 'events-e2e',
};

export default defineConfig({
  testDir: './tests',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: WEB_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  // Playwright starts the whole stack, waits until each part is ready, and stops it at the end.
  webServer: [
    {
      name: 'redis',
      command: `redis-server --port ${REDIS_PORT} --save '' --appendonly no`,
      port: REDIS_PORT,
      reuseExistingServer: true, // fine to share the dev Redis
    },
    {
      name: 'db',
      command: 'node packages/db/src/serve.ts',
      cwd: '..',
      port: DB_PORT,
      env: { PGLITE_DIR: 'memory', PGLITE_PORT: String(DB_PORT) },
      reuseExistingServer: false,
    },
    {
      name: 'api',
      command: 'node apps/api/src/server.ts',
      cwd: '..',
      url: `http://127.0.0.1:${API_PORT}/health/ready`,
      env: {
        ...backendEnv,
        PORT: String(API_PORT),
        CORS_ORIGINS: `${WEB_URL},http://127.0.0.1:${WEB_PORT}`,
      },
      reuseExistingServer: false,
    },
    {
      name: 'worker',
      command: 'node apps/worker/src/main.ts',
      cwd: '..',
      env: { ...backendEnv, LOG_LEVEL: 'info', RELAY_INTERVAL_MS: '100' },
      wait: { stdout: /worker started/ },
      reuseExistingServer: false,
    },
    {
      name: 'web',
      // Serve the production build (pnpm build runs first), with the same /api proxy as dev.
      command: 'pnpm --filter @taskflow/web exec vite preview',
      cwd: '..',
      url: WEB_URL,
      env: { WEB_PORT: String(WEB_PORT), API_URL: `http://127.0.0.1:${API_PORT}` },
      reuseExistingServer: false,
    },
  ],
});
