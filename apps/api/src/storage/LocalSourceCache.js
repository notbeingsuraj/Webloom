import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';

/**
 * Persistent file-backed cache for source extraction results.
 * This replaces the former SQLite SourceCache while preserving the
 * synchronous get/set interface used by BusinessDataExtractor.
 */
export class LocalSourceCache {
  constructor(options = {}) {
    const dataRoot = path.resolve(options.dataRoot || process.env.WEBLOOM_DATA_DIR || path.join(process.cwd(), 'data'));
    this.filePath = options.filePath || path.join(dataRoot, 'cache', 'source-cache.json');
    this.defaultTtlMs = Number(options.ttlMs || process.env.SOURCE_CACHE_TTL_MS || 24 * 60 * 60 * 1000);
    this.entries = new Map();
    this._load();
  }

  _load() {
    try {
      const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
      for (const [key, entry] of Object.entries(parsed || {})) {
        if (entry && typeof entry === 'object') this.entries.set(key, entry);
      }
    } catch (error) {
      if (error.code !== 'ENOENT' && error instanceof SyntaxError) {
        const quarantine = `${this.filePath}.corrupt-${Date.now()}`;
        try { fs.renameSync(this.filePath, quarantine); } catch {}
      } else if (error.code !== 'ENOENT') {
        throw error;
      }
    }
  }

  _persist() {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const temporary = `${this.filePath}.${process.pid}.${randomUUID()}.tmp`;
    fs.writeFileSync(temporary, JSON.stringify(Object.fromEntries(this.entries), null, 2), 'utf8');
    fs.renameSync(temporary, this.filePath);
  }

  _key(url, provider) {
    return createHash('sha256').update(`${provider || 'unknown'}:${url}`).digest('hex');
  }

  get(url, provider = 'unknown') {
    const key = this._key(url, provider);
    const entry = this.entries.get(key);
    if (!entry) return null;
    if (entry.expiresAt && Date.now() > new Date(entry.expiresAt).getTime()) {
      this.entries.delete(key);
      this._persist();
      return null;
    }
    return entry;
  }

  set(url, result, options = {}) {
    const provider = options.provider || 'unknown';
    const ttlMs = Number(options.ttlMs || this.defaultTtlMs);
    const retrievedAt = new Date().toISOString();
    const entry = {
      url, provider, result, retrievedAt,
      expiresAt: ttlMs > 0 ? new Date(Date.now() + ttlMs).toISOString() : null
    };
    this.entries.set(this._key(url, provider), entry);
    this._persist();
    return entry;
  }

  delete(url, provider = 'unknown') {
    const removed = this.entries.delete(this._key(url, provider));
    if (removed) this._persist();
    return removed;
  }

  clear() {
    this.entries.clear();
    this._persist();
  }

  stats() {
    return { entries: this.entries.size, filePath: this.filePath };
  }
}

let singleton;
export function getSourceCache(options) {
  if (!singleton) singleton = new LocalSourceCache(options);
  return singleton;
}
