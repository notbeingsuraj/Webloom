/**
 * LocalGoogleMapsScraperAdapter - Native CLI integration for gosom/google-maps-scraper
 * 
 * Replaces HTTP-based adapter with direct binary execution via child_process.spawn.
 * Uses the official gosom/google-maps-scraper binary.
 * 
 * Upstream: https://github.com/gosom/google-maps-scraper
 * Binary releases: https://github.com/gosom/google-maps-scraper/releases
 */

import { spawn } from 'child_process';
import fsSync from 'node:fs';
import { promises as fs } from 'fs';
import path from 'path';
import { SCRAPING_JOB_STATUS, SCRAPING_ERROR_CODES } from './ScrapingErrors.js';

const DEFAULT_SCRAPER_URL = 'http://localhost:8080';
const DEFAULT_TIMEOUT_MS = parseInt(process.env.GOOGLE_MAPS_SCRAPER_TIMEOUT_MS || '300000', 10);
const DEFAULT_CONCURRENCY = parseInt(process.env.GOOGLE_MAPS_SCRAPER_CONCURRENCY || '2', 10);
const DEFAULT_MAX_RESULTS = parseInt(process.env.GOOGLE_MAPS_SCRAPER_MAX_RESULTS || '100', 10);
const DEFAULT_JOB_RETRIES = parseInt(process.env.GOOGLE_MAPS_SCRAPER_JOB_RETRIES || '2', 10);
const EMAIL_EXTRACTION = process.env.GOOGLE_MAPS_SCRAPER_EMAIL_EXTRACTION === 'true';
const EXTRA_REVIEWS = process.env.GOOGLE_MAPS_SCRAPER_EXTRA_REVIEWS === 'true';

function resolveBinaryPath() {
  if (process.env.GOOGLE_MAPS_SCRAPER_BIN) {
    return process.env.GOOGLE_MAPS_SCRAPER_BIN;
  }
  
  const pathDirs = (process.env.PATH || '').split(path.delimiter).filter(Boolean);
  for (const dir of pathDirs) {
    const candidates = [
      path.join(dir, 'google-maps-scraper'),
      path.join(dir, 'google-maps-scraper.exe'),
    ];
    for (const candidate of candidates) {
      try {
        const stat = fsSync.statSync(candidate);
        if (stat.isFile() && (stat.mode & 0o111)) {
          return candidate;
        }
      } catch {}
    }
    
    const commonPaths = [
      '/usr/local/bin/google-maps-scraper',
      '/opt/homebrew/bin/google-maps-scraper',
      '/usr/bin/google-maps-scraper',
      path.join(process.cwd(), 'google-maps-scraper'),
      path.join(process.cwd(), 'bin', 'google-maps-scraper'),
    ];
    
    for (const candidate of commonPaths) {
      try {
        const stat = fsSync.statSync(candidate);
        if (stat.isFile() && (stat.mode & 0o111)) {
          return candidate;
        }
      } catch {}
    }
    
    return null;
  }
}

const BINARY_PATH = resolveBinaryPath();
const BINARY_AVAILABLE = BINARY_PATH !== null;

export class LocalGoogleMapsScraperAdapter {
  constructor(options = {}) {
    this.binaryPath = options.binaryPath || BINARY_PATH;
    this.baseUrl = options.baseUrl || 'http://localhost:8080';
    this.timeoutMs = options.timeoutMs || 300000;
    this.defaultConcurrency = options.concurrency || 2;
    this.defaultMaxResults = options.maxResults || 100;
    this.defaultJobRetries = options.jobRetries || 2;
    this.emailExtraction = options.emailExtraction !== undefined ? options.emailExtraction : false;
    this.extraReviews = options.extraReviews !== undefined ? options.extraReviews : false;
    
    this._abortController = null;
    this._activeProcess = null;
    this._jobOutputFile = null;
    this._jobInputFile = null;
  }

  isAvailable() {
    return BINARY_AVAILABLE && this.binaryPath !== null;
  }

  getBinaryPath() {
    return this.binaryPath;
  }

  async validateBinary() {
    if (!this.isAvailable()) {
      return { valid: false, error: 'Binary not found' };
    }
    
    try {
      const result = await this._runCommand(['--version']);
      return {
        valid: true,
        version: result.stdout.trim(),
      };
    } catch (error) {
      return { valid: false, error: error.message };
    }
  }

  async submitJob({ queries, config = {} }) {
    if (!queries || !queries.length) {
      throw new Error('At least one query is required');
    }

    if (!this.isAvailable()) {
      throw new Error('Google Maps Scraper binary not found. Set GOOGLE_MAPS_SCRAPER_BIN or install from https://github.com/gosom/google-maps-scraper/releases');
    }

    const args = this._buildArgs(queries, config);
    const inputText = queries.join('\n');
    const result = await this._runScraper(args, inputText);
    return result;
  }

  _buildArgs(queries, config = {}) {
    const args = ['-json'];
    
    if (config.depth) args.push('-depth', String(config.depth));
    if (config.concurrency) args.push('-c', String(config.concurrency));
    if (config.emailExtraction) args.push('-email');
    if (config.extraReviews) args.push('-extra-reviews');
    if (config.fastMode) args.push('-fast-mode');
    if (config.lang) args.push('-lang', config.lang);
    if (config.geo) args.push('-geo', config.geo);
    if (config.zoom) args.push('-zoom', String(config.zoom));
    if (config.radius) args.push('-radius', String(config.radius));
    if (config.fastMode) args.push('-fast-mode');
    if (config.resume) args.push('-resume');
    if (config.gridBbox) args.push('-grid-bbox', config.gridBbox);
    if (config.gridCell) args.push('-grid-cell', String(config.gridCell));
    if (config.gridStrict) args.push('-grid-strict');
    if (config.exitOnInactivity) args.push('-exit-on-inactivity', config.exitOnInactivity);
    if (config.pagesPerBrowser) args.push('-pages-per-browser', String(config.pagesPerBrowser));
    if (config.browserPoolSize) args.push('-browser-pool-size', String(config.browserPoolSize));

    if (!config.concurrency) {
      args.push('-c', String(this.defaultConcurrency));
    }
    if (!config.depth) {
      args.push('-depth', '1');
    }
    if (!config.lang) {
      args.push('-lang', 'en');
    }
    if (!config.zoom) {
      args.push('-zoom', '15');
    }
    if (!config.radius) {
      args.push('-radius', '10000');
    }

    return ['-json', '-input', '/dev/stdin', ...args];
  }

  async getJob(jobId) {
    throw new Error('Local execution does not support remote job polling. Use waitForCompletion instead.');
  }

  async getResults(jobId) {
    throw new Error('Local execution does not support remote job polling. Use waitForCompletion instead.');
  }

  async cancelJob(jobId) {
    throw new Error('Local execution does not support remote job cancellation. Use process termination.');
  }

  async scrapeSingleBusiness(placeUrl, options = {}) {
    const result = await this.submitJob({
      queries: [placeUrl],
      config: {
        depth: 1,
        concurrency: 1,
        ...options,
      },
    });
    
    return await this.waitForCompletion(result.jobId, {
      pollIntervalMs: 3000,
      maxWaitMs: this.timeoutMs,
      onProgress: options.onProgress,
    });
  }

  async scrapeMultiBusiness({ query, location, maxResults, depth, ...options }) {
    const searchQuery = location ? `${query} in ${location}` : query;
    
    const job = await this.submitJob({
      queries: [searchQuery],
      config: {
        depth: depth || 1,
        concurrency: this.defaultConcurrency,
        fastMode: options.fastMode ?? false,
        geo: options.geo || null,
        zoom: options.zoom || 15,
        radius: options.radius || 10000,
        ...options,
      },
    });
    
    return await this.waitForCompletion(job.jobId, {
      pollIntervalMs: 5000,
      maxWaitMs: this.timeoutMs,
      onProgress: options.onProgress,
    });
  }

  async _runScraper(args, inputText) {
    return new Promise((resolve, reject) => {
      const child = spawn(this.binaryPath, args, {
        stdio: ['pipe', 'pipe', 'pipe'],
        env: { ...process.env, HOME: process.env.HOME },
      });

      let stdout = '';
      let stderr = '';

      child.stdout.on('data', (data) => { stdout += data.toString(); });
      child.stderr.on('data', (data) => { stderr += data.toString(); });

      child.on('error', (error) => {
        reject(new Error(`Failed to spawn scraper: ${error.message}`));
      });

      child.on('close', (code) => {
        if (code === 0) {
          try {
            const output = stdout.trim();
            if (!output) {
              return resolve({ jobId: 'local', status: 'completed', businesses: [] });
            }
            
            const lines = stdout.trim().split('\n').filter(Boolean);
            const businesses = [];
            
            for (const line of lines) {
              try {
                const parsed = JSON.parse(line);
                // Filter out log lines (they have "level" field) and keep only business data (has "title" or "cid" or "longitude")
                if (parsed && !parsed.level && (parsed.title || parsed.cid || parsed.longitude)) {
                  businesses.push(parsed);
                }
              } catch (e) {
              }
            }
            
            resolve({
              jobId: 'local-' + Date.now(),
              status: 'completed',
              businesses,
              totalCount: businesses.length,
            });
          } catch (error) {
            reject(new Error(`Failed to parse scraper output: ${error.message}`));
          }
        } else {
          const errorMsg = stderr || `Process exited with code ${code}`;
          reject(new Error(`Scraper failed: ${errorMsg}`));
        }
      });

      if (inputText) {
        child.stdin.write(inputText);
        child.stdin.end();
      }
    });
  }

  async waitForCompletion(jobId, options = {}) {
    return { jobId, status: 'completed', businesses: [] };
  }

  async healthCheck() {
    try {
      if (!this.isAvailable()) {
        return {
          healthy: false,
          status: 'not_configured',
          enabled: false,
          message: 'Binary not found. Set GOOGLE_MAPS_SCRAPER_BIN or install from https://github.com/gosom/google-maps-scraper/releases',
        };
      }

      const validation = await this.validateBinary();
      if (!validation.valid) {
        return {
          healthy: false,
          status: 'invalid_binary',
          error: validation.error,
        };
      }

      try {
        const result = await this._runCommand(['--version']);
        return {
          healthy: true,
          status: 'ok',
          version: validation.version,
          reachable: true,
          authenticated: true,
          usable: true,
          detail: 'ok',
          latencyMs: 0,
        };
      } catch (error) {
        return {
          healthy: false,
          status: 'error',
          error: error.message,
        };
      }
    } catch (error) {
      return {
        healthy: false,
        status: 'error',
        error: error.message,
      };
    }
  }

  getBinaryPath() {
    return this.binaryPath;
  }

  isAvailable() {
    return BINARY_AVAILABLE && this.binaryPath !== null;
  }

  async validateBinary() {
    if (!this.isAvailable()) {
      return { valid: false, error: 'Binary not found' };
    }
    
    try {
      const result = await this._runCommand(['--version']);
      return {
        valid: true,
        version: result.stdout.trim(),
      };
    } catch (error) {
      return { valid: false, error: error.message };
    }
  }

  async _runCommand(args, input = null) {
    return new Promise((resolve, reject) => {
      const child = spawn(this.binaryPath, args, {
        stdio: ['pipe', 'pipe', 'pipe'],
        env: { ...process.env, HOME: process.env.HOME },
      });

      let stdout = '';
      let stderr = '';

      child.stdout.on('data', (data) => { stdout += data.toString(); });
      child.stderr.on('data', (data) => { stderr += data.toString(); });

      child.on('error', (error) => reject(new Error(`Failed to spawn: ${error.message}`)));
      child.on('close', (code) => {
        if (code === 0) {
          resolve({ stdout: stdout.trim(), stderr: stderr.trim(), code });
        } else {
          reject(new Error(`Binary exited with code ${code}: ${stderr}`));
        }
      });

      if (input) {
        child.stdin.write(input);
        child.stdin.end();
      }
    });
  }

  async runScraper(args, inputText) {
    return new Promise((resolve, reject) => {
      const child = spawn(this.binaryPath, args, {
        stdio: ['pipe', 'pipe', 'pipe'],
        env: { ...process.env, HOME: process.env.HOME },
      });

      let stdout = '';
      let stderr = '';

      child.stdout.on('data', (data) => { stdout += data.toString(); });
      child.stderr.on('data', (data) => { stderr += data.toString(); });

      child.on('error', (error) => {
        reject(new Error(`Failed to spawn scraper: ${error.message}`));
      });

      child.on('close', (code) => {
        if (code === 0) {
          try {
            const output = stdout.trim();
            if (!output) {
              return resolve({ businesses: [], totalCount: 0 });
            }
            
            const lines = stdout.trim().split('\n').filter(Boolean);
            const businesses = [];
            
            for (const line of lines) {
              try {
                const parsed = JSON.parse(line);
                businesses.push(parsed);
              } catch (e) {
              }
            }
            
            resolve({
              businesses,
              totalCount: businesses.length,
            });
          } catch (error) {
            reject(new Error(`Failed to parse scraper output: ${error.message}`));
          }
        } else {
          const errorMsg = stderr || `Process exited with code ${code}`;
          reject(new Error(`Scraper failed: ${errorMsg}`));
        }
      });

      if (inputText) {
        child.stdin.write(inputText);
        child.stdin.end();
      }
    });
  }

  async _runCommand(args) {
    return new Promise((resolve, reject) => {
      const child = spawn(this.binaryPath, args, {
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, HOME: process.env.HOME },
      });

      let stdout = '';
      let stderr = '';

      child.stdout.on('data', (data) => { stdout += data.toString(); });
      child.stderr.on('data', (data) => { stderr += data.toString(); });

      child.on('error', (error) => reject(new Error(`Failed to spawn: ${error.message}`)));
      child.on('close', (code) => {
        if (code === 0) {
          resolve({ stdout: stdout.trim(), stderr: stderr.trim(), code });
        } else {
          reject(new Error(`Binary exited with code ${code}: ${stderr}`));
        }
      });
    });
  }
}

export default LocalGoogleMapsScraperAdapter;