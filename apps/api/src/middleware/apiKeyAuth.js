import { createHash, randomUUID } from 'node:crypto';
import { localStore } from '../storage/LocalFileStore.js';

const API_KEY_PREFIX = 'wl_';
const KEY_STORE = 'api-keys/index.json';

function hashKey(key) {
  return createHash('sha256').update(String(key)).digest('hex');
}

async function readKeys() {
  await localStore.initialize();
  const keys = await localStore.readJSON(KEY_STORE, []);
  return Array.isArray(keys) ? keys : [];
}

async function writeKeys(keys) {
  await localStore.writeJSON(KEY_STORE, keys);
}

export async function validateApiKey(req) {
  const authHeader = req.headers.authorization;
  let apiKey = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  if (!apiKey) apiKey = req.headers['x-api-key'];
  if (!apiKey) return { valid: false, error: 'API key required (Authorization: Bearer or X-API-Key)' };
  if (typeof apiKey !== 'string' || !apiKey.startsWith(API_KEY_PREFIX)) return { valid: false, error: 'Invalid API key format' };

  try {
    const keys = await readKeys();
    const keyHash = hashKey(apiKey);
    const record = keys.find((item) => item.keyHash === keyHash && !item.revokedAt);
    if (!record) return { valid: false, error: 'Invalid or revoked API key' };
    record.lastUsedAt = new Date().toISOString();
    await writeKeys(keys);
    return { valid: true, agency: {
      agency_id: record.agencyId, agency_name: record.agencyName, tier: record.tier,
      rate_limit: record.rateLimit, created_at: record.createdAt, last_used_at: record.lastUsedAt
    }};
  } catch (error) {
    return { valid: false, error: 'Local API key storage unavailable' };
  }
}

export async function requireApiKey(req, res, next) {
  const result = await validateApiKey(req);
  if (!result.valid) return res.status(result.error.includes('storage') ? 503 : 401).json({ success: false, error: result.error });
  req.agency = result.agency;
  return next();
}

export async function createApiKey(agencyName, tier = 'pilot') {
  if (typeof agencyName !== 'string' || !agencyName.trim()) throw new Error('Agency name is required');
  const keys = await readKeys();
  const key = `${API_KEY_PREFIX}${randomUUID().replace(/-/g, '')}`;
  const record = {
    id: randomUUID(), keyHash: hashKey(key), agencyId: randomUUID(), agencyName: agencyName.trim(),
    tier, rateLimit: tier === 'pilot' ? 1000 : tier === 'growth' ? 10000 : 100000,
    createdAt: new Date().toISOString(), lastUsedAt: null, revokedAt: null
  };
  keys.push(record);
  await writeKeys(keys);
  return { key, agencyId: record.agencyId, tier: record.tier };
}

export async function revokeApiKey(keyHash, agencyId = null) {
  const keys = await readKeys();
  const record = keys.find((item) => item.keyHash === keyHash && (!agencyId || item.agencyId === agencyId));
  if (!record) return false;
  record.revokedAt = new Date().toISOString();
  await writeKeys(keys);
  return true;
}

export async function listApiKeys(agencyId) {
  const keys = await readKeys();
  return keys.filter((item) => item.agencyId === agencyId).map((item) => ({
    key_hash: item.keyHash, agency_id: item.agencyId, agency_name: item.agencyName,
    tier: item.tier, rate_limit: item.rateLimit, created_at: item.createdAt,
    last_used_at: item.lastUsedAt, revoked_at: item.revokedAt
  }));
}
