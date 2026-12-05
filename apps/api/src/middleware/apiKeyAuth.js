/**
 * API Key Authentication Middleware
 * Simple API key validation for agency programmatic access.
 * Keys are stored in SQLite with agency metadata.
 */
import { getRawDb, initializeDatabase } from '../db/client.js';
import { v4 as uuidv4 } from 'uuid';

const API_KEY_PREFIX = 'wl_';

/**
 * Validate API key from Authorization header (Bearer) or X-API-Key header.
 * Returns { valid: true, agency } or { valid: false, error }
 */
export async function validateApiKey(req) {
  // Try Authorization: Bearer <key>
  const authHeader = req.headers.authorization;
  let apiKey = null;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    apiKey = authHeader.slice(7).trim();
  }
  // Fallback: X-API-Key header
  if (!apiKey) {
    apiKey = req.headers['x-api-key'];
  }
  if (!apiKey) {
    return { valid: false, error: 'API key required (Authorization: Bearer or X-API-Key)' };
  }

  if (!apiKey.startsWith(API_KEY_PREFIX)) {
    return { valid: false, error: 'Invalid API key format' };
  }

  try {
    await initializeDatabase();
    const db = getRawDb();
    const row = db.prepare(`
      SELECT agency_id, agency_name, tier, rate_limit, created_at, last_used_at
      FROM api_keys WHERE key_hash = ? AND revoked_at IS NULL
    `).get(hashKey(apiKey));

    if (!row) {
      return { valid: false, error: 'Invalid or revoked API key' };
    }

    // Update last_used_at
    db.prepare('UPDATE api_keys SET last_used_at = ? WHERE key_hash = ?')
      .run(new Date().toISOString(), hashKey(apiKey));

    return { valid: true, agency: row };
  } catch (e) {
    return { valid: false, error: 'Authentication service unavailable' };
  }
}

/**
 * Express middleware: requires valid API key.
 * Attaches req.agency = { agency_id, agency_name, tier, rate_limit }
 */
export async function requireApiKey(req, res, next) {
  const result = await validateApiKey(req);
  if (!result.valid) {
    return res.status(401).json({ success: false, error: result.error });
  }
  req.agency = result.agency;
  next();
}

/**
 * Create a new API key for an agency.
 * Returns { key, key_hash, agency_id }
 */
export async function createApiKey(agencyName, tier = 'pilot') {
  await initializeDatabase();
  const db = getRawDb();
  
  const agencyId = uuidv4();
  const rawKey = `${API_KEY_PREFIX}${uuidv4().replace(/-/g, '')}`;
  const keyHash = hashKey(rawKey);
  
  const rateLimit = tier === 'pilot' ? 1000 : tier === 'growth' ? 10000 : 100000;
  
  db.prepare(`
    INSERT INTO api_keys (key_hash, agency_id, agency_name, tier, rate_limit, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(keyHash, agencyId, agencyName, tier, rateLimit, new Date().toISOString());
  
  return { key: rawKey, agencyId, tier };
}

/**
 * Revoke an API key.
 */
export async function revokeApiKey(keyHash) {
  await initializeDatabase();
  const db = getRawDb();
  db.prepare('UPDATE api_keys SET revoked_at = ? WHERE key_hash = ?')
    .run(new Date().toISOString(), keyHash);
}

/**
 * List API keys for an agency (returns hashed keys only).
 */
export async function listApiKeys(agencyId) {
  await initializeDatabase();
  const db = getRawDb();
  return db.prepare(`
    SELECT key_hash, agency_id, agency_name, tier, rate_limit, created_at, last_used_at, revoked_at
    FROM api_keys WHERE agency_id = ?
  `).all(agencyId);
}

function hashKey(key) {
  // Simple hash for storage — not cryptographic, just obfuscation
  // In production, use bcrypt or argon2
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    const char = key.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash;
  }
  return `hash_${Math.abs(hash).toString(16)}_${key.slice(-8)}`;
}

// Initialize API keys table
export async function initApiKeysTable() {
  await initializeDatabase();
  const db = getRawDb();
  db.exec(`
    CREATE TABLE IF NOT EXISTS api_keys (
      key_hash TEXT PRIMARY KEY,
      agency_id TEXT NOT NULL,
      agency_name TEXT NOT NULL,
      tier TEXT NOT NULL DEFAULT 'pilot',
      rate_limit INTEGER NOT NULL DEFAULT 1000,
      created_at TEXT NOT NULL,
      last_used_at TEXT,
      revoked_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_api_keys_agency ON api_keys(agency_id);
  `);
}