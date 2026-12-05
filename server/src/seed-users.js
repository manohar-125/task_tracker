import './env.js';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcrypt';
import { pool } from './db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SEED_SQL_PATH = path.resolve(__dirname, '../../db/seed.sql');

const BCRYPT_ROUNDS = 10;

function parseUserEntry(raw) {
  const parts = raw.split('|');
  if (parts.length < 3) {
    throw new Error(
      `Invalid user specification "${raw}". Expected format: "Name|email@example.com|password"`
    );
  }
  const name = parts[0].trim();
  const email = parts[1].trim().toLowerCase();
  const password = parts.slice(2).join('|');

  if (!name || !email || !password) {
    throw new Error(`Invalid user entry "${raw}": name, email, and password are all required.`);
  }
  return { name, email, password };
}

function collectUsersFromEnvAndArgs(argv) {
  const users = [];

  // 1. SEED_USERS env var: JSON array or semicolon-delimited "Name|email|password;..."
  const seedUsersEnv = process.env.SEED_USERS?.trim();
  if (seedUsersEnv) {
    if (seedUsersEnv.startsWith('[')) {
      const parsed = JSON.parse(seedUsersEnv);
      if (!Array.isArray(parsed)) {
        throw new Error('SEED_USERS JSON must be an array of { name, email, password } objects.');
      }
      for (const item of parsed) {
        if (!item?.name || !item?.email || !item?.password) {
          throw new Error('Each item in SEED_USERS JSON must include name, email, and password.');
        }
        users.push({
          name: String(item.name).trim(),
          email: String(item.email).trim().toLowerCase(),
          password: String(item.password),
        });
      }
    } else {
      for (const chunk of seedUsersEnv.split(';').map((s) => s.trim()).filter(Boolean)) {
        users.push(parseUserEntry(chunk));
      }
    }
  }

  // 2. Single-user env vars: SEED_USER_NAME, SEED_USER_EMAIL, SEED_USER_PASSWORD
  if (process.env.SEED_USER_NAME || process.env.SEED_USER_EMAIL || process.env.SEED_USER_PASSWORD) {
    const name = process.env.SEED_USER_NAME?.trim();
    const email = process.env.SEED_USER_EMAIL?.trim().toLowerCase();
    const password = process.env.SEED_USER_PASSWORD;
    if (!name || !email || !password) {
      throw new Error(
        'SEED_USER_NAME, SEED_USER_EMAIL, and SEED_USER_PASSWORD must all be provided together.'
      );
    }
    users.push({ name, email, password });
  }

  // 3. CLI args: repeatable --user "Name|email|password" or positional "<Name>" "<email>" "<password>"
  const positional = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--user') {
      const next = argv[i + 1];
      if (!next) {
        throw new Error('--user flag requires a value: "Name|email|password"');
      }
      users.push(parseUserEntry(next));
      i += 1;
    } else if (arg.startsWith('--user=')) {
      users.push(parseUserEntry(arg.slice('--user='.length)));
    } else if (arg === '--help' || arg === '-h') {
      printUsage();
      process.exit(0);
    } else {
      positional.push(arg);
    }
  }

  if (positional.length > 0) {
    if (positional.length % 3 !== 0) {
      throw new Error(
        'Positional arguments must be provided in triples: "<Name>" "<email>" "<password>"'
      );
    }
    for (let i = 0; i < positional.length; i += 3) {
      const name = positional[i].trim();
      const email = positional[i + 1].trim().toLowerCase();
      const password = positional[i + 2];
      if (!name || !email || !password) {
        throw new Error('Name, email, and password cannot be empty.');
      }
      users.push({ name, email, password });
    }
  }

  return users;
}

function printUsage() {
  console.log(`Usage:
  node src/seed-users.js --user "Ravi Kumar|ravi@site.com|StrongPass123" --user "Anita Rao|anita@site.com|StrongPass456"
  node src/seed-users.js "Ravi Kumar" "ravi@site.com" "StrongPass123"

Or via environment variables:
  SEED_USERS='[{"name":"Ravi Kumar","email":"ravi@site.com","password":"StrongPass123"}]' node src/seed-users.js
  SEED_USERS="Ravi Kumar|ravi@site.com|StrongPass123;Anita Rao|anita@site.com|StrongPass456" node src/seed-users.js
  SEED_USER_NAME="Ravi Kumar" SEED_USER_EMAIL="ravi@site.com" SEED_USER_PASSWORD="StrongPass123" node src/seed-users.js`);
}

async function main() {
  const usersToSeed = collectUsersFromEnvAndArgs(process.argv.slice(2));

  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is required in environment or server/.env');
  }

  const seedSql = await fs.readFile(SEED_SQL_PATH, 'utf8');

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Run schema + 57 fixed site tasks seed
    await client.query(seedSql);
    const countRes = await client.query('SELECT COUNT(*)::int AS total FROM tasks');
    console.log(`Database schema verified. Tasks present: ${countRes.rows[0].total}`);

    if (usersToSeed.length === 0) {
      console.log('No user accounts supplied via CLI args or env vars; skipped user seeding.');
      printUsage();
    } else {
      for (const user of usersToSeed) {
        const passwordHash = await bcrypt.hash(user.password, BCRYPT_ROUNDS);
        await client.query(
          `INSERT INTO users (name, email, password_hash)
           VALUES ($1, $2, $3)
           ON CONFLICT (email)
           DO UPDATE SET name = EXCLUDED.name, password_hash = EXCLUDED.password_hash`,
          [user.name, user.email, passwordHash]
        );
        console.log(`Seeded user account: ${user.name} <${user.email}>`);
      }
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error('Seed failed:', err.message);
  process.exit(1);
});
