import { loadConfig } from '../config.ts';
import { createDatabase } from '../db/client.ts';

// Run migrations as a separate step (for example a deploy job), not only at app startup.
const config = loadConfig();
const database = createDatabase(config.DATABASE_URL);
await database.migrate();
await database.close();
console.log('Migrations applied.');
