import { migrate, pool } from './index.js';

await migrate();
console.log('Database schema is up to date.');
await pool.end();
