import { readFileSync } from 'fs';
import { join } from 'path';
import { getPool, closePool } from './pool';

export async function initializeDatabase(): Promise<void> {
  const pool = getPool();
  const schema = readFileSync(join(__dirname, 'schema.sql'), 'utf-8');
  await pool.query(schema);
  console.log('Database schema initialized');
}

// Run directly: tsx src/db/init.ts
if (require.main === module) {
  initializeDatabase()
    .then(() => {
      console.log('Done');
      return closePool();
    })
    .catch((err) => {
      console.error('Schema init failed:', err);
      process.exit(1);
    });
}
