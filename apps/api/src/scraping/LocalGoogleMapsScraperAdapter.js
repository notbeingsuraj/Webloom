/**
 * Native CLI adapter for gosom/google-maps-scraper.
 *
 * Runs the official release binary directly. No Docker daemon, scraper HTTP
 * service, or database is required. The binary writes JSON Lines to a
 * per-request temporary file, which avoids mixing progress logs with results.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

const DEFAULT_TIMEOUT_MS = Number.parseInt(process.env.GOOGLE_MAPS_SCRAPER_TIMEOUT_MS || '45000', 10);
const DEFAULT_CONCURRENCY = Number.parseInt(process.env.GOOGLE_MAPS_SCRAPER_CONCURRENCY || '1', 10);
const DEFAULT_MAX_RESULTS = Number.parseInt(process.env.GOOGLE_MAPS_SCRAPER_MAX_RESULTS || '10', 10);

function isExecutable(file) {
  try {
    const stat = fs.statSync(file);
    return stat.isFile() && (process.platform === 'win32' || (stat.mode & 0o111) !== 0);
  } catch {
    return false;
  }
}

function resolveBinaryPath() {
  const explicit = process.env.GOOGLE_MAPS_SCRAPER_BIN;
  if (explicit) return isExecutable(explicit) ? explicit : null;

  const names = process.platform === 'win32'
    ? ['google-maps-scraper.exe', 'google-maps-scraper']
    : ['google-maps-scraper'];
  const candidates = [];
  for (const dir of (process.env.PATH || '').split(path.delimiter).filter(Boolean)) {
    for (const name of names) candidates.push(path.join(dir, name));
  }
  candidates.push(
    path.join(os.homedir(), '.local', 'bin', 'google-maps-scraper'),
    '/usr/local/bin/google-maps-scraper',
    '/opt/homebrew/bin/google-maps-scraper',
    '/usr/bin/google-maps-scraper',
    path.resolve(process.cwd(), 'google-maps-scraper'),
    path.resolve(process.cwd(), 'bin', 'google-maps-scraper'),
  );
  return candidates.find(isExecutable) || null;
}

function parseJsonLines(text) {
  return String(text || '').split(/\r?\n/).filter(Boolean).flatMap((line) => {
    try {
      const value = JSON.parse(line);
      if (!value || typeof value !== 'object') return [];
      // The upstream CLI emits JSONL business objects. Ignore structured logs.
      if (value.level || value.msg || value.time && !value.title && !value.name) return [];
      return [value];
    } catch {
      return [];
    }
  });
}

export class LocalGoogleMapsScraperAdapter {
  constructor(options = {}) {
    this.binaryPath = options.binaryPath || resolveBinaryPath();
    this.timeoutMs = options.timeoutMs || DEFAULT_TIMEOUT_MS;
    this.defaultConcurrency = options.concurrency || DEFAULT_CONCURRENCY;
    this.defaultMaxResults = options.maxResults || DEFAULT_MAX_RESULTS;
    this.activeProcesses = new Set();
  }

  isAvailable() {
    return Boolean(this.binaryPath && isExecutable(this.binaryPath));
  }

  getBinaryPath() {
    return this.binaryPath;
  }

  async validateBinary() {
    if (!this.isAvailable()) return { valid: false, error: 'Official scraper binary not found' };
    try {
      const result = await this._run(['-help'], { timeoutMs: 10000 });
      return { valid: true, version: 'native-cli-ready' };
    } catch (error) {
      return { valid: false, error: error.message };
    }
  }

  async healthCheck() {
    // Availability is a filesystem/executable check. Spawning `-help` on every
    // lead request adds process overhead and can itself stall; keep the full
    // binary validation available as an explicit diagnostic operation.
    if (this.isAvailable()) {
      return { healthy: true, usable: true, enabled: true, status: 'ok', version: 'native-cli-ready', binaryPath: this.binaryPath };
    }
    return {
      healthy: false,
      usable: false,
      enabled: false,
      status: 'not_configured',
      error: 'Official scraper binary not found',
      message: 'Install the official native binary with scripts/install-google-maps-scraper.sh',
    };
  }

  _buildArgs(inputFile, outputFile, config = {}) {
    const args = [
      '-input', inputFile,
      '-results', outputFile,
      '-json',
      '-depth', String(config.depth ?? 1),
      '-c', String(config.concurrency ?? this.defaultConcurrency),
      '-lang', String(config.lang || 'en'),
      '-exit-on-inactivity', String(config.exitOnInactivity || '3m'),
    ];
    if (config.emailExtraction) args.push('-email');
    if (config.extraReviews) args.push('-extra-reviews');
    if (config.fastMode) args.push('-fast-mode');
    if (config.geo) args.push('-geo', String(config.geo));
    if (config.zoom != null) args.push('-zoom', String(config.zoom));
    if (config.radius != null) args.push('-radius', String(config.radius));
    return args;
  }

  async submitJob({ queries, config = {} }) {
    if (!Array.isArray(queries) || !queries.length) throw new Error('At least one Google Maps query is required');
    if (!this.isAvailable()) {
      throw new Error('Google Maps Scraper binary not found. Run scripts/install-google-maps-scraper.sh or set GOOGLE_MAPS_SCRAPER_BIN.');
    }

    const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'webloom-gmaps-'));
    const inputFile = path.join(dir, 'queries.txt');
    const outputFile = path.join(dir, 'results.jsonl');
    await fs.promises.writeFile(inputFile, queries.map(String).join('\n') + '\n', 'utf8');

    try {
      const args = this._buildArgs(inputFile, outputFile, config);
      const run = await this._run(args, {
        timeoutMs: config.timeoutMs || this.timeoutMs,
        onProgress: config.onProgress,
      });
      const output = await fs.promises.readFile(outputFile, 'utf8').catch(() => '');
      const businesses = parseJsonLines(output);
      const maxResults = Number(config.maxResults || this.defaultMaxResults);
      const limited = Number.isFinite(maxResults) && maxResults > 0 ? businesses.slice(0, maxResults) : businesses;
      return {
        jobId: `local-${randomUUID()}`,
        status: 'completed',
        businesses: limited,
        totalCount: limited.length,
        stderr: run.stderr.slice(-2000),
        source: 'gosom/google-maps-scraper',
      };
    } finally {
      await fs.promises.rm(dir, { recursive: true, force: true }).catch(() => {});
    }
  }

  async scrapeSingleBusiness(placeUrl, options = {}) {
    const result = await this.submitJob({
      queries: [placeUrl],
      config: { depth: 1, concurrency: 1, maxResults: 1, ...options },
    });
    // Empty acquisition is not an exception: independent fallback sources must run.
    if (!result.businesses.length) {
      return { ...result, status: 'no_results', warning: 'Scraper completed successfully but returned no matching business records' };
    }
    return result;
  }

  async scrapeMultiBusiness({ query, location, maxResults, depth, ...options }) {
    const searchQuery = location ? `${query} in ${location}` : query;
    return this.submitJob({
      queries: [searchQuery],
      config: { depth: depth || 1, maxResults: maxResults || this.defaultMaxResults, ...options },
    });
  }

  async waitForCompletion(jobId) {
    return { jobId, status: 'completed', businesses: [], totalCount: 0 };
  }

  async getJob() {
    throw new Error('Local CLI execution does not expose remote jobs');
  }

  async getResults() {
    throw new Error('Local CLI execution returns results directly from submitJob');
  }

  async cancelJob() {
    for (const child of this.activeProcesses) child.kill('SIGTERM');
    return { status: 'cancelled' };
  }

  destroy() {
    for (const child of this.activeProcesses) child.kill('SIGTERM');
    this.activeProcesses.clear();
  }

  async _run(args, { timeoutMs = this.timeoutMs, onProgress } = {}) {
    return new Promise((resolve, reject) => {
      const child = spawn(this.binaryPath, args, {
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, DISABLE_TELEMETRY: process.env.DISABLE_TELEMETRY || '1' },
      });
      this.activeProcesses.add(child);
      let stdout = '';
      let stderr = '';
      let settled = false;
      const finish = (error, result) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.activeProcesses.delete(child);
        error ? reject(error) : resolve(result);
      };
      const timer = setTimeout(() => {
        child.kill('SIGTERM');
        const forceTimer = setTimeout(() => {
          if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
        }, 1500);
        forceTimer.unref?.();
        finish(new Error(`Google Maps scraper timed out after ${timeoutMs}ms`));
      }, timeoutMs);
      child.stdout.on('data', chunk => { stdout += chunk.toString(); });
      child.stderr.on('data', chunk => {
        const value = chunk.toString();
        stderr += value;
        if (onProgress) onProgress({ status: 'scraping', message: value.trim() });
      });
      child.once('error', error => finish(new Error(`Could not start Google Maps scraper: ${error.message}`)));
      child.once('close', code => {
        if (code === 0) finish(null, { stdout, stderr, code });
        else finish(new Error(`Google Maps scraper exited with code ${code}: ${stderr.slice(-3000)}`));
      });
    });
  }
}

export default LocalGoogleMapsScraperAdapter;
