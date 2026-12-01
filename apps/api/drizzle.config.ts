import { defineConfig } from 'drizzle-kit';

// drizzle-kit reads the TypeScript schema and writes SQL migration files to ./drizzle.
// We commit those files. The app applies them at startup or with `pnpm db:migrate`.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
});
