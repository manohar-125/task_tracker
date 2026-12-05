import dns from 'node:dns';
import net from 'node:net';
import pg from 'pg';

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  console.warn('Warning: DATABASE_URL is not set. Database queries will fail until configured.');
}

const publicResolver = new dns.Resolver();
publicResolver.setServers(['1.1.1.1', '8.8.8.8', '9.9.9.9']);

const DNS_CACHE_TTL_MS = 5 * 60 * 1000;
const dnsCache = new Map();

function resolvePublicIpv4(hostname) {
  const cached = dnsCache.get(hostname);
  if (cached && Date.now() < cached.expiresAt) {
    return Promise.resolve(cached.addresses);
  }

  return new Promise((resolve, reject) => {
    publicResolver.resolve4(hostname, (err, addresses) => {
      if (!err && addresses && addresses.length > 0) {
        dnsCache.set(hostname, {
          addresses,
          expiresAt: Date.now() + DNS_CACHE_TTL_MS,
        });
        return resolve(addresses);
      }

      // Retry once if UDP packet dropped
      publicResolver.resolve4(hostname, (retryErr, retryAddresses) => {
        if (!retryErr && retryAddresses && retryAddresses.length > 0) {
          dnsCache.set(hostname, {
            addresses: retryAddresses,
            expiresAt: Date.now() + DNS_CACHE_TTL_MS,
          });
          return resolve(retryAddresses);
        }
        return reject(retryErr || err || new Error(`Could not resolve ${hostname}`));
      });
    });
  });
}

/**
 * Fall back to public DNS (1.1.1.1 / 8.8.8.8 / 9.9.9.9) when local DNS fails.
 */
function lookupWithFallback(hostname, options, callback) {
  let opts = options;
  let cb = callback;
  if (typeof opts === 'function') {
    cb = opts;
    opts = {};
  }

  dns.lookup(hostname, opts, (err, address, family) => {
    if (!err || (err.code !== 'ENOTFOUND' && err.code !== 'EAI_AGAIN')) {
      return cb(err, address, family);
    }

    resolvePublicIpv4(hostname)
      .then((addresses) => {
        if (opts?.all) {
          return cb(
            null,
            addresses.map((addr) => ({ address: addr, family: 4 }))
          );
        }
        return cb(null, addresses[0], 4);
      })
      .catch(() => cb(err));
  });
}

function createSocketStream() {
  const socket = new net.Socket();
  const originalConnect = socket.connect.bind(socket);
  socket.connect = (port, host) => {
    if (typeof port === 'object' && port !== null) {
      return originalConnect({ lookup: lookupWithFallback, ...port });
    }
    return originalConnect({ port, host, lookup: lookupWithFallback });
  };
  return socket;
}

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL?.includes('localhost')
    ? false
    : { rejectUnauthorized: false },
  stream: createSocketStream,
});

const SCHEMA_MIGRATION_SQL = `
  ALTER TABLE tasks ADD COLUMN IF NOT EXISTS last_updated_by INT REFERENCES users(id);
  ALTER TABLE tasks ADD COLUMN IF NOT EXISTS last_action VARCHAR(100);
  ALTER TABLE tasks ADD COLUMN IF NOT EXISTS last_comment TEXT;

  ALTER TABLE task_photos ADD COLUMN IF NOT EXISTS comment TEXT;
  ALTER TABLE task_photos ADD COLUMN IF NOT EXISTS deleted_by INT REFERENCES users(id);
  ALTER TABLE task_photos ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

  CREATE TABLE IF NOT EXISTS task_updates (
    id SERIAL PRIMARY KEY,
    task_id INT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    user_id INT NOT NULL REFERENCES users(id),
    action_type VARCHAR(30) NOT NULL
      CHECK (action_type IN ('status_change', 'photo_upload', 'photo_delete')),
    status VARCHAR(20),
    comment TEXT,
    photo_id INT REFERENCES task_photos(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
`;

let schemaReadyPromise = null;

/**
 * Idempotently ensure audit, comment, and soft-delete schema additions exist.
 */
export function ensureSchema() {
  if (!schemaReadyPromise) {
    schemaReadyPromise = pool.query(SCHEMA_MIGRATION_SQL).catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }
  return schemaReadyPromise;
}

/**
 * Execute a parameterized SQL query against the PostgreSQL pool.
 * @param {string} text
 * @param {Array<unknown>} [params]
 */
export function query(text, params = []) {
  return pool.query(text, params);
}
