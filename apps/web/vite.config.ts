import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

const API = process.env.API_URL ?? 'http://127.0.0.1:3700';

// The browser calls /api/...; Vite forwards it to the API and strips /api.
// Browser and API then share one origin: the session cookie is first-party,
// CORS is not needed, and SameSite=Lax works. Production does the same with nginx.
const proxy = {
  '/api': {
    target: API,
    changeOrigin: false, // keep Host and Origin as the browser sent them (CSRF check)
    rewrite: (path: string) => path.replace(/^\/api/, ''),
  },
};

export default defineConfig({
  plugins: [react()],
  server: { port: Number(process.env.WEB_PORT ?? 5700), strictPort: true, proxy },
  preview: { port: Number(process.env.WEB_PORT ?? 5701), strictPort: true, proxy },
  build: { sourcemap: true },
  test: {
    environment: 'jsdom',
    setupFiles: ['test/setup.ts'],
    include: ['test/**/*.test.tsx', 'test/**/*.test.ts'],
  },
});
