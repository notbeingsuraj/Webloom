import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

const DEFAULT_ROOT = path.resolve(process.env.WEBLOOM_DATA_DIR || path.join(process.cwd(), 'data'));

function safeSegments(relativePath) {
  if (typeof relativePath !== 'string' || !relativePath.trim()) throw new Error('A relative storage path is required');
  const normalized = relativePath.replace(/\\/g, '/');
  const segments = normalized.split('/').filter(Boolean);
  if (!segments.length || segments.some((part) => part === '.' || part === '..' || part.includes('\0'))) {
    throw new Error('Unsafe storage path');
  }
  return segments;
}

export class LocalFileStore {
  constructor(root = DEFAULT_ROOT) {
    this.root = path.resolve(root);
    this.writeQueues = new Map();
  }

  resolve(relativePath) {
    const target = path.resolve(this.root, ...safeSegments(relativePath));
    if (target !== this.root && !target.startsWith(this.root + path.sep)) throw new Error('Storage path escapes data directory');
    return target;
  }

  async initialize() {
    await fs.mkdir(this.root, { recursive: true });
    for (const directory of ['leads', 'businesses', 'markets', 'trends', 'predictions', 'opportunities', 'reports', 'metadata', 'backups', 'api-keys', 'website-audits']) {
      await fs.mkdir(this.resolve(directory), { recursive: true });
    }
    const versionPath = this.resolve('metadata/schema-version.json');
    try {
      await fs.access(versionPath);
    } catch {
      await this.writeJSON('metadata/schema-version.json', { version: 1, createdAt: new Date().toISOString() });
    }
    return this.root;
  }

  async readJSON(relativePath, fallback = null) {
    const filePath = this.resolve(relativePath);
    try {
      const raw = await fs.readFile(filePath, 'utf8');
      return JSON.parse(raw);
    } catch (error) {
      if (error.code === 'ENOENT') return fallback;
      if (error instanceof SyntaxError) {
        const quarantine = filePath + '.corrupt-' + Date.now();
        await fs.rename(filePath, quarantine).catch(() => {});
        throw new Error(`Corrupt JSON moved to ${path.basename(quarantine)}`);
      }
      throw error;
    }
  }

  async writeJSON(relativePath, value) {
    const filePath = this.resolve(relativePath);
    const previous = this.writeQueues.get(filePath) || Promise.resolve();
    const operation = previous.catch(() => {}).then(async () => {
      await fs.mkdir(path.dirname(filePath), { recursive: true });
      const temporaryPath = filePath + '.' + process.pid + '.' + randomUUID() + '.tmp';
      const payload = JSON.stringify(value, null, 2) + '\n';
      try {
        await fs.writeFile(temporaryPath, payload, { encoding: 'utf8', flag: 'wx' });
        await fs.rename(temporaryPath, filePath);
      } catch (error) {
        await fs.rm(temporaryPath, { force: true }).catch(() => {});
        throw error;
      }
      return value;
    });
    this.writeQueues.set(filePath, operation);
    try {
      return await operation;
    } finally {
      if (this.writeQueues.get(filePath) === operation) this.writeQueues.delete(filePath);
    }
  }

  async appendJSONL(relativePath, value) {
    const filePath = this.resolve(relativePath);
    const previous = this.writeQueues.get(filePath) || Promise.resolve();
    const operation = previous.catch(() => {}).then(async () => {
      await fs.mkdir(path.dirname(filePath), { recursive: true });
      await fs.appendFile(filePath, JSON.stringify(value) + '\n', 'utf8');
      return value;
    });
    this.writeQueues.set(filePath, operation);
    try {
      return await operation;
    } finally {
      if (this.writeQueues.get(filePath) === operation) this.writeQueues.delete(filePath);
    }
  }

  async listJSON(relativeDirectory) {
    const directory = this.resolve(relativeDirectory);
    try {
      const entries = await fs.readdir(directory, { withFileTypes: true });
      const files = entries.filter((entry) => entry.isFile() && entry.name.endsWith('.json')).sort((a, b) => a.name.localeCompare(b.name));
      const records = [];
      for (const entry of files) {
        try {
          const record = await this.readJSON(`${relativeDirectory}/${entry.name}`, null);
          if (record !== null) records.push(record);
        } catch (error) {
          console.warn(`[local-store] Skipping unreadable record ${entry.name}: ${error.message}`);
        }
      }
      return records;
    } catch (error) {
      if (error.code === 'ENOENT') return [];
      throw error;
    }
  }

  async delete(relativePath) {
    await fs.rm(this.resolve(relativePath), { force: true, recursive: true });
  }

  async stats() {
    await this.initialize();
    const result = { root: this.root, files: 0, bytes: 0, byDirectory: {} };
    const walk = async (directory, relative = '') => {
      const entries = await fs.readdir(directory, { withFileTypes: true });
      for (const entry of entries) {
        const rel = path.posix.join(relative, entry.name);
        if (relative === '' && entry.name === 'backups') continue;
        const full = path.join(directory, entry.name);
        if (entry.isDirectory()) await walk(full, rel);
        else {
          const stat = await fs.stat(full);
          result.files += 1;
          result.bytes += stat.size;
          const bucket = rel.split('/')[0] || 'root';
          result.byDirectory[bucket] = (result.byDirectory[bucket] || 0) + stat.size;
        }
      }
    };
    await walk(this.root);
    return result;
  }

  async createBackup() {
    await this.initialize();
    const backupName = `backup-${new Date().toISOString().replace(/[:.]/g, '-')}`;
    const backupPath = this.resolve(`backups/${backupName}`);
    await fs.mkdir(backupPath, { recursive: true });
    const copy = async (source, destination, relative = '') => {
      const entries = await fs.readdir(source, { withFileTypes: true });
      for (const entry of entries) {
        if (relative === '' && entry.name === 'backups') continue;
        const from = path.join(source, entry.name);
        const to = path.join(destination, entry.name);
        if (entry.isDirectory()) {
          await fs.mkdir(to, { recursive: true });
          await copy(from, to, path.posix.join(relative, entry.name));
        } else {
          await fs.copyFile(from, to);
        }
      }
    };
    await copy(this.root, backupPath);
    return { name: backupName, path: backupPath, createdAt: new Date().toISOString() };
  }
}

export const localStore = new LocalFileStore();
export default localStore;
