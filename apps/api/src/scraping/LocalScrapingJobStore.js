/**
 * LocalScrapingJobStore - File-based job persistence for local scraper
 * 
 * Replaces SQLite-based storage with JSON file-based persistence.
 * Uses atomic writes and directory-based job storage.
 */

import { promises as fs } from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { SCRAPING_JOB_STATUS } from './ScrapingErrors.js';

export class LocalScrapingJobStore {
  constructor(dataDir) {
    this.dataDir = dataDir;
    this.jobsDir = path.join(dataDir, 'jobs');
    this.resultsDir = path.join(dataDir, 'results');
    this.inputsDir = path.join(dataDir, 'inputs');
    this.initialized = false;
  }

  async initialize() {
    if (this.initialized) return;
    
    await fs.mkdir(this.dataDir, { recursive: true });
    await fs.mkdir(this.jobsDir, { recursive: true });
    await fs.mkdir(this.resultsDir, { recursive: true });
    await fs.mkdir(this.inputsDir, { recursive: true });
    this.initialized = true;
  }

  /**
   * Create a new scraping job record
   */
  async createJob(job) {
    await this.initialize();
    
    const jobFile = path.join(this.jobsDir, `${job.jobId}.json`);
    const jobData = {
      ...job,
      createdAt: job.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    
    // Atomic write: write to temp file then rename
    const tempFile = `${jobFile}.tmp`;
    await fs.writeFile(tempFile, JSON.stringify(jobData, null, 2), 'utf8');
    await fs.rename(tempFile, jobFile);
    
    return true;
  }

  /**
   * Get a scraping job by ID
   */
  async getJob(jobId) {
    await this.initialize();
    
    const jobFile = path.join(this.jobsDir, `${jobId}.json`);
    
    try {
      const content = await fs.readFile(jobFile, 'utf8');
      return JSON.parse(content);
    } catch (error) {
      if (error.code === 'ENOENT') {
        return null;
      }
      throw error;
    }
  }

  /**
   * Update a scraping job
   */
  async updateJob(jobId, updates) {
    await this.initialize();
    
    const job = await this.getJob(jobId);
    if (!job) return null;
    
    const updated = {
      ...job,
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    
    const jobFile = path.join(this.jobsDir, `${jobId}.json`);
    const tempFile = `${jobFile}.tmp`;
    
    await fs.writeFile(tempFile, JSON.stringify(updated, null, 2), 'utf8');
    await fs.rename(tempFile, jobFile);
    
    return updated;
  }

  /**
   * Delete a job and its associated files
   */
  async deleteJob(jobId) {
    await this.initialize();
    
    const job = await this.getJob(jobId);
    if (!job) return false;
    
    // Delete job metadata
    const jobFile = path.join(this.jobsDir, `${jobId}.json`);
    await fs.unlink(jobFile).catch(() => {});
    
    // Delete results file if exists
    const resultsFile = path.join(this.resultsDir, `${jobId}.jsonl`);
    await fs.unlink(resultsFile).catch(() => {});
    
    // Delete input file
    const inputFile = path.join(this.inputsDir, `${jobId}.txt`);
    await fs.unlink(inputFile).catch(() => {});
    
    return true;
  }

  /**
   * List jobs with optional filters
   */
  async listJobs(filters = {}) {
    await this.initialize();
    
    const files = await fs.readdir(this.jobsDir);
    const jobs = [];
    
    for (const file of files) {
      if (!file.endsWith('.json')) continue;
      
      try {
        const content = await fs.readFile(path.join(this.jobsDir, file), 'utf8');
        const job = JSON.parse(content);
        
        // Apply filters
        if (filters.status && job.status !== filters.status) continue;
        
        jobs.push({
          jobId: job.jobId,
          status: job.status,
          queries: job.queries,
          config: job.config,
          totalPlaces: job.totalPlaces || 0,
          completedPlaces: job.completedPlaces || 0,
          failedPlaces: job.failedPlaces || 0,
          progress: job.progress || 0,
          createdAt: job.createdAt,
          startedAt: job.startedAt,
          completedAt: job.completedAt,
          error: job.error,
        });
      } catch (error) {
        console.warn(`Failed to read job ${file}:`, error.message);
      }
    }
    
    // Sort by createdAt descending
    jobs.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    
    // Apply pagination
    const limit = Math.min(filters?.limit || 50, 200);
    const offset = filters?.offset || 0;
    const total = jobs.length;
    const jobsPage = jobs.slice(offset, offset + limit);
    
    return { jobs: jobsPage, total, limit: filters?.limit || 50, offset: filters?.offset || 0 };
  }

  /**
   * Update job with new data
   */
  async updateJob(jobId, updates) {
    const jobFile = path.join(this.jobsDir, `${jobId}.json`);
    const tempFile = `${jobFile}.tmp`;
    
    try {
      const content = await fs.readFile(jobFile, 'utf8');
      const job = JSON.parse(content);
      
      const updated = {
        ...job,
        ...updates,
        updatedAt: new Date().toISOString(),
      };
      
      await fs.writeFile(tempFile, JSON.stringify(updated, null, 2), 'utf8');
      await fs.rename(tempFile, jobFile);
      
      return updated;
    } catch (error) {
      if (error.code === 'ENOENT') {
        return null;
      }
      throw error;
    }
  }

  /**
   * Get job results
   */
  async getResults(jobId) {
    const resultsFile = path.join(this.resultsDir, `${jobId}.jsonl`);
    
    try {
      const content = await fs.readFile(resultsFile, 'utf8');
      const lines = content.trim().split('\n').filter(Boolean);
      return lines.map(line => JSON.parse(line));
    } catch (error) {
      if (error.code === 'ENOENT') {
        return [];
      }
      throw error;
    }
  }

  /**
   * Save results incrementally
   */
  async appendResults(jobId, businesses) {
    await this.initialize();
    const resultsFile = path.join(this.resultsDir, `${jobId}.jsonl`);
    
    const lines = businesses.map(b => JSON.stringify(b)).join('\n') + '\n';
    await fs.appendFile(resultsFile, lines, 'utf8');
  }

  /**
   * Save input queries for a job
   */
  async saveInput(jobId, queries) {
    await this.initialize();
    const inputFile = path.join(this.inputsDir, `${jobId}.txt`);
    await fs.writeFile(inputFile, queries.join('\n'), 'utf8');
  }

  /**
   * Get input queries for a job
   */
  async getInput(jobId) {
    const inputFile = path.join(this.inputsDir, `${jobId}.txt`);
    
    try {
      const content = await fs.readFile(inputFile, 'utf8');
      return content.trim().split('\n').filter(Boolean);
    } catch (error) {
      if (error.code === 'ENOENT') return [];
      throw error;
    }
  }

  /**
   * Get job status without full results
   */
  async getJobStatus(jobId) {
    const job = await this.getJob(jobId);
    if (!job) return null;
    
    return {
      jobId: job.jobId,
      status: job.status,
      progress: job.progress || 0,
      totalPlaces: job.totalPlaces || 0,
      completedPlaces: job.completedPlaces || 0,
      failedPlaces: job.failedPlaces || 0,
      error: job.error,
      createdAt: job.createdAt,
      startedAt: job.startedAt,
      completedAt: job.completedAt,
    };
  }

  /**
   * Clean up old jobs (optional maintenance)
   */
  async cleanup(maxAgeDays = 30) {
    await this.initialize();
    const files = await fs.readdir(this.jobsDir);
    const cutoff = Date.now() - maxAgeDays * 24 * 60 * 60 * 1000;
    
    for (const file of files) {
      if (!file.endsWith('.json')) continue;
      
      try {
        const jobFile = path.join(this.jobsDir, file);
        const stats = await fs.stat(jobFile);
        
        if (stats.mtimeMs < cutoff) {
          const jobId = file.replace('.json', '');
          await this.deleteJob(jobId.replace('.json', ''));
        }
      } catch (error) {
        console.warn(`Failed to clean up job ${file}:`, error.message);
      }
    }
  }
}

export default LocalScrapingJobStore;