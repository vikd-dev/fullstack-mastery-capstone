import { loadConfig } from '../config.ts';
import { createDatabase } from '../db/client.ts';
import { DEMO_PASSWORD, DEMO_USERS, seedDemo } from '../db/seed.ts';

const config = loadConfig();
const database = createDatabase(config.DATABASE_URL);
await database.migrate();
const { orgId, created } = await seedDemo(database.db);
await database.close();

console.log(created ? 'Seeded the demo org.' : 'The demo org exists. Nothing to do.');
console.log(`orgId: ${orgId}`);
for (const u of DEMO_USERS) console.log(`  ${u.role.padEnd(6)} ${u.email}`);
console.log(`Password for all demo users (local demo only): ${DEMO_PASSWORD}`);
