import pg from 'pg';

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  console.warn('Warning: DATABASE_URL is not set. Database queries will fail until configured.');
}

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL?.includes('localhost')
    ? false
    : { rejectUnauthorized: false },
});

/**
 * Execute a parameterized SQL query against the PostgreSQL pool.
 * @param {string} text
 * @param {Array<unknown>} [params]
 */
export function query(text, params = []) {
  return pool.query(text, params);
}
