/**
 * Scraping Job Manager
 * 
 * Manages scraping job lifecycle and state persistence for the Google Maps Scraper API.
 * The actual scraping is performed by the local gosom/google-maps-scraper binary.
 * This manager tracks job metadata, status, and provides a clean interface for the API routes.
 */

import { v4 as uuidv4 } from 'uuid';
import { config } from '../config/env.js';
import { LocalGoogleMapsScraperAdapter } from '../scraping/LocalGoogleMapsScraperAdapter.js';
import { LocalScrapingJobStore } from '../scraping/LocalScrapingJobStore.js';
import { SCRAPING_JOB_STATUS, SCRAPING_ERROR_CODES, ScrapingError } from '../scraping/ScrapingErrors.js';

const SCRAPER_ENABLED = config.googleMapsScraper.enabled;
const SCRAPER_BASE_URL = config.googleMapsScraper.baseUrl;
const SCRAPER_TIMEOUT_MS = config.googleMapsScraper.timeoutMs;
const SCRAPER_CONCURRENCY = config.googleMapsScraper.concurrency;
const SCRAPER_MAX_RESULTS = config.googleMapsScraper.maxResults;
const SCRAPER_JOB_RETRIES = config.googleMapsScraper.jobRetries;
const SCRAPER_EMAIL_EXTRACTION = config.googleMapsScraper.emailExtraction;
const SCRAPER_EXTRA_REVIEWS = config.googleMapsScraper.extraReviews;
const SCRAPER_DATA_DIR = config.googleMapsScraper.dataDir || './data/google-maps-scraper';
const SCRAPER_BINARY_PATH = config.googleMapsScraper.binaryPath;

// Active scraper adapter instance
let scraperAdapter = null;

// Local job store instance
const jobStore = new LocalScrapingJobStore(SCRAPER_DATA_DIR);

/**
 * Initialize database readiness tracking
 */
export function setDbReady(ready) {
  // No-op for file-based storage
}

/**
 * Get or create the scraper adapter instance
 */
function getScraperAdapter() {
  if (!scraperAdapter && SCRAPER_ENABLED) {
    scraperAdapter = new LocalGoogleMapsScraperAdapter({
      baseUrl: SCRAPER_BASE_URL,
      timeoutMs: SCRAPER_TIMEOUT_MS,
      concurrency: SCRAPER_CONCURRENCY,
      maxResults: SCRAPER_MAX_RESULTS,
      jobRetries: SCRAPER_JOB_RETRIES,
      emailExtraction: SCRAPER_EMAIL_EXTRACTION,
      extraReviews: SCRAPER_EXTRA_REVIEWS,
      binaryPath: SCRAPER_BINARY_PATH,
    });
  }
  return scraperAdapter;
}

/**
 * Create a new scraping job record
 */
function createJobRecord(queries, config = {}) {
  const jobId = uuidv4();
  const now = new Date().toISOString();
  
  return {
    jobId,
    status: SCRAPING_JOB_STATUS.PENDING,
    queries: Array.isArray(queries) ? queries : [queries],
    config: {
      depth: config.depth ?? 1,
      maxResults: config.maxResults ?? SCRAPER_MAX_RESULTS,
      emailExtraction: config.emailExtraction ?? SCRAPER_EMAIL_EXTRACTION,
      extraReviews: config.extraReviews ?? SCRAPER_EXTRA_REVIEWS,
      fastMode: config.fastMode ?? false,
      concurrency: config.concurrency ?? SCRAPER_CONCURRENCY,
      ...config,
    },
    totalPlaces: 0,
    completedPlaces: 0,
    failedPlaces: 0,
    progress: 0,
    createdAt: now,
    startedAt: null,
    completedAt: null,
    results: null,
    error: null,
    retryCount: 0,
    externalJobId: null,
  };
}

/**
 * Update job record with new data
 */
async function updateJob(jobId, updates) {
  return jobStore.updateJob(jobId, updates);
}

/**
 * Get job by ID
 */
async function getJob(jobId) {
  return jobStore.getJob(jobId);
}

/**
 * Delete job by ID
 */
async function deleteJob(jobId) {
  return jobStore.deleteJob(jobId);
}

/**
 * List jobs with optional filters
 */
async function listJobs(filters = {}) {
  return jobStore.listJobs(filters);
}

/**
 * Submit a job to the external scraper
 */
async function submitToScraper(job) {
  const adapter = getScraperAdapter();
  
  if (!adapter) {
    throw new ScrapingError(
      'Google Maps Scraper is not enabled. Set GOOGLE_MAPS_SCRAPER_ENABLED=true',
      SCRAPING_ERROR_CODES.SCRAPER_NOT_CONFIGURED
    );
  }
  
  try {
    const result = await adapter.submitJob({
      queries: job.queries,
      config: job.config,
    });
    
    // Check if this is a local adapter (returns results immediately)
    const isLocalAdapter = result.businesses !== undefined;
    
    if (isLocalAdapter) {
      // Local adapter returns results immediately - store them directly
      return {
        externalJobId: result.jobId,
        externalStatus: result.status,
        businesses: result.businesses,
        totalCount: result.totalCount,
        isLocal: true,
      };
    }
    
    // HTTP adapter - returns job ID for polling
    return {
      externalJobId: result.jobId,
      externalStatus: result.status,
      isLocal: false,
    };
  } catch (error) {
    throw ScrapingError.fromApiError(error, { jobId: job.jobId });
  }
}

/**
 * Poll external scraper for job status
 */
async function pollExternalJob(externalJobId) {
  const adapter = getScraperAdapter();
  
  if (!adapter) {
    throw new ScrapingError(
      'Google Maps Scraper is not enabled',
      SCRAPING_ERROR_CODES.SCRAPER_NOT_CONFIGURED
    );
  }
  
  try {
    return await adapter.getJob(externalJobId);
  } catch (error) {
    throw ScrapingError.fromApiError(error, { externalJobId });
  }
}

/**
 * Get results from external scraper
 */
async function getExternalResults(externalJobId) {
  const adapter = getScraperAdapter();
  
  if (!adapter) {
    throw new ScrapingError(
      'Google Maps Scraper is not enabled',
      SCRAPING_ERROR_CODES.SCRAPER_NOT_CONFIGURED
    );
  }
  
  try {
    return await adapter.getResults(externalJobId);
  } catch (error) {
    throw ScrapingError.fromApiError(error, { externalJobId });
  }
}

/**
 * Cancel external job
 */
async function cancelExternalJob(externalJobId) {
  const adapter = getScraperAdapter();
  
  if (!adapter) {
    throw new ScrapingError(
      'Google Maps Scraper is not enabled',
      SCRAPING_ERROR_CODES.SCRAPER_NOT_CONFIGURED
    );
  }
  
  try {
    return await adapter.cancelJob(externalJobId);
  } catch (error) {
    throw ScrapingError.fromApiError(error, { externalJobId });
  }
}

/**
 * Map external scraper status to internal status
 */
function mapExternalStatus(externalStatus) {
  const statusMap = {
    'pending': SCRAPING_JOB_STATUS.PENDING,
    'queued': SCRAPING_JOB_STATUS.QUEUED,
    'scraping': SCRAPING_JOB_STATUS.SCRAPING,
    'normalizing': SCRAPING_JOB_STATUS.NORMALIZING,
    'enriching': SCRAPING_JOB_STATUS.ENRICHING,
    'completed': SCRAPING_JOB_STATUS.COMPLETED,
    'failed': SCRAPING_JOB_STATUS.FAILED,
    'partial': SCRAPING_JOB_STATUS.PARTIAL,
    'cancelled': SCRAPING_JOB_STATUS.CANCELLED,
    'retrying': SCRAPING_JOB_STATUS.RETRYING,
  };
  
  return statusMap[externalStatus] || SCRAPING_JOB_STATUS.PENDING;
}

/**
 * Process job status update from external scraper
 */
async function syncJobStatus(jobId) {
  const job = await jobStore.getJob(jobId);
  if (!job || !job.externalJobId) return job;
  
  // Skip sync for local jobs (results already stored)
  if (job.externalJobId.startsWith('local-')) {
    return job;
  }
  
  if ([
    SCRAPING_JOB_STATUS.COMPLETED,
    SCRAPING_JOB_STATUS.FAILED,
    SCRAPING_JOB_STATUS.CANCELLED,
  ].includes(job.status)) {
    return job; // Terminal state, no need to sync
  }
  
  try {
    const externalJob = await pollExternalJob(job.externalJobId);
    const newStatus = mapExternalStatus(externalJob.status);
    
    const updates = {
      status: newStatus,
      progress: externalJob.progress ?? job.progress,
      totalPlaces: externalJob.total_places ?? job.totalPlaces,
      completedPlaces: externalJob.completed_places ?? job.completedPlaces,
      failedPlaces: externalJob.failed_places ?? job.failedPlaces,
      error: externalJob.error ?? job.error,
    };
    
    if (newStatus === SCRAPING_JOB_STATUS.SCRAPING && !job.startedAt) {
      updates.startedAt = new Date().toISOString();
    }
    
    if ([
      SCRAPING_JOB_STATUS.COMPLETED,
      SCRAPING_JOB_STATUS.FAILED,
      SCRAPING_JOB_STATUS.CANCELLED,
    ].includes(newStatus)) {
      updates.completedAt = new Date().toISOString();
      
      // Fetch results if completed
      if (newStatus === SCRAPING_JOB_STATUS.COMPLETED || newStatus === SCRAPING_JOB_STATUS.PARTIAL) {
        try {
          const results = await getExternalResults(job.externalJobId);
          updates.results = results;
        } catch (err) {
          console.error(`[ScrapingJobManager] Failed to fetch results for ${jobId}:`, err.message);
        }
      }
    }
    
    return updateJob(jobId, updates);
  } catch (error) {
    console.error(`[ScrapingJobManager] Failed to sync job ${jobId}:`, error.message);
    return job;
  }
}

/**
 * Start background polling for active jobs
 */
const pollingIntervals = new Map();

function startPolling(jobId, intervalMs = 5000) {
  if (pollingIntervals.has(jobId)) return;
  
  const interval = setInterval(async () => {
    const job = await jobStore.getJob(jobId);
    if (!job) {
      stopPolling(jobId);
      return;
    }
    
    if ([
      SCRAPING_JOB_STATUS.COMPLETED,
      SCRAPING_JOB_STATUS.FAILED,
      SCRAPING_JOB_STATUS.CANCELLED,
    ].includes(job.status)) {
      stopPolling(jobId);
      return;
    }
    
    await syncJobStatus(jobId);
  }, intervalMs);
  
  pollingIntervals.set(jobId, interval);
}

function stopPolling(jobId) {
  const interval = pollingIntervals.get(jobId);
  if (interval) {
    clearInterval(interval);
    pollingIntervals.delete(jobId);
  }
}

/**
 * ScrapingJobManager - Main export
 */
export const ScrapingJobManager = {
  /**
   * Create and submit a new scraping job
   */
  async createJob(queries, config = {}) {
    // Validate queries
    if (!queries || !Array.isArray(queries) || queries.length === 0) {
      throw new ScrapingError('At least one query is required', SCRAPING_ERROR_CODES.MISSING_QUERIES);
    }
    
    // Validate each query is a valid Google Maps URL or search query
    for (const query of queries) {
      if (typeof query !== 'string' || query.trim().length === 0) {
        throw new ScrapingError('Invalid query: must be a non-empty string', SCRAPING_ERROR_CODES.INVALID_QUERY);
      }
    }
    
    // Check if scraper is enabled
    if (!SCRAPER_ENABLED) {
      throw new ScrapingError(
        'Google Maps Scraper is not enabled. Set GOOGLE_MAPS_SCRAPER_ENABLED=true',
        SCRAPING_ERROR_CODES.SCRAPER_NOT_CONFIGURED
      );
    }
    
    // Create job record
    const job = createJobRecord(queries, config);
    await jobStore.createJob(job);
    
    // Submit to external scraper
    try {
      const submitResult = await submitToScraper(job);
      
      if (submitResult.isLocal) {
        // Local adapter - results are immediately available
        await jobStore.updateJob(job.jobId, {
          externalJobId: submitResult.externalJobId,
          status: SCRAPING_JOB_STATUS.COMPLETED,
          startedAt: new Date().toISOString(),
          completedAt: new Date().toISOString(),
          results: submitResult.businesses,
          totalPlaces: submitResult.totalCount,
          completedPlaces: submitResult.totalCount,
          progress: 100,
        });
        
        // Return updated job
        return jobStore.getJob(job.jobId);
      }
      
      // HTTP adapter - update job with external ID and status
      await jobStore.updateJob(job.jobId, {
        externalJobId: submitResult.externalJobId,
        status: mapExternalStatus(submitResult.externalStatus),
        startedAt: submitResult.externalStatus !== 'pending' ? new Date().toISOString() : null,
      });
      
      // Start polling for status updates
      startPolling(job.jobId);
      
      return job;
    } catch (error) {
      // Mark job as failed
      await jobStore.updateJob(job.jobId, {
        status: SCRAPING_JOB_STATUS.FAILED,
        error: error.message,
        completedAt: new Date().toISOString(),
      });
      throw error;
    }
  },
  
  /**
   * Get job by ID
   */
  async getJob(jobId) {
    return jobStore.getJob(jobId);
  },
  
  /**
   * Get job with auto-sync from external scraper
   */
  async getJobWithSync(jobId) {
    const job = await jobStore.getJob(jobId);
    if (!job) return null;
    
    if (job.externalJobId && ![
      SCRAPING_JOB_STATUS.COMPLETED,
      SCRAPING_JOB_STATUS.FAILED,
      SCRAPING_JOB_STATUS.CANCELLED,
    ].includes(job.status)) {
      return await syncJobStatus(jobId);
    }
    
    return job;
  },
  
  /**
   * Cancel a job
   */
  async cancelJob(jobId) {
    const job = await jobStore.getJob(jobId);
    if (!job) {
      throw new ScrapingError('Job not found', SCRAPING_ERROR_CODES.JOB_NOT_FOUND);
    }
    
    if ([
      SCRAPING_JOB_STATUS.COMPLETED,
      SCRAPING_JOB_STATUS.FAILED,
      SCRAPING_JOB_STATUS.CANCELLED,
    ].includes(job.status)) {
      throw new ScrapingError(
        'Cannot cancel job in terminal state',
        SCRAPING_ERROR_CODES.JOB_ALREADY_COMPLETED
      );
    }
    
    // Cancel external job if exists
    if (job.externalJobId) {
      try {
        await cancelExternalJob(job.externalJobId);
      } catch (err) {
        console.warn(`[ScrapingJobManager] Failed to cancel external job ${job.externalJobId}:`, err.message);
      }
    }
    
    stopPolling(jobId);
    
    return jobStore.updateJob(jobId, {
      status: SCRAPING_JOB_STATUS.CANCELLED,
      completedAt: new Date().toISOString(),
    });
  },
  
  /**
   * Retry a failed job
   */
  async retryJob(jobId) {
    const job = await jobStore.getJob(jobId);
    if (!job) {
      throw new ScrapingError('Job not found', SCRAPING_ERROR_CODES.JOB_NOT_FOUND);
    }
    
    if (![
      SCRAPING_JOB_STATUS.FAILED,
      SCRAPING_JOB_STATUS.PARTIAL,
      SCRAPING_JOB_STATUS.CANCELLED,
    ].includes(job.status)) {
      throw new ScrapingError(
        'Job is not in a retryable state',
        SCRAPING_ERROR_CODES.JOB_ALREADY_COMPLETED
      );
    }
    
    // Create new job with same parameters
    const newJob = createJobRecord(job.queries, job.config);
    newJob.retryCount = job.retryCount + 1;
    await jobStore.createJob(newJob);
    
    // Submit to external scraper
    try {
      const { externalJobId, externalStatus } = await submitToScraper(newJob);
      
      await jobStore.updateJob(newJob.jobId, {
        externalJobId,
        status: mapExternalStatus(externalStatus),
        startedAt: externalStatus !== 'pending' ? new Date().toISOString() : null,
      });
      
      startPolling(newJob.jobId);
      
      return newJob;
    } catch (error) {
      await jobStore.updateJob(newJob.jobId, {
        status: SCRAPING_JOB_STATUS.FAILED,
        error: error.message,
        completedAt: new Date().toISOString(),
      });
      throw error;
    }
  },
  
  /**
   * List jobs with filters
   */
  async listJobs(filters = {}) {
    return jobStore.listJobs(filters);
  },
  
  /**
   * Delete a job record
   */
  async deleteJob(jobId) {
    stopPolling(jobId);
    return jobStore.deleteJob(jobId);
  },
  
  /**
   * Check scraper health
   */
  async healthCheck() {
    const adapter = getScraperAdapter();
    if (!adapter) {
      return {
        healthy: false,
        status: 'not_configured',
        enabled: false,
      };
    }
    
    try {
      return await adapter.healthCheck();
    } catch (error) {
      return {
        healthy: false,
        status: 'unreachable',
        error: error.message,
        enabled: true,
      };
    }
  },
  
  /**
   * Get scraper metrics
   */
  async getMetrics() {
    const adapter = getScraperAdapter();
    if (!adapter) return { enabled: false };
    
    try {
      return await adapter.getMetrics();
    } catch (error) {
      return { error: error.message };
    }
  },
  
  /**
   * Cleanup all resources
   */
  destroy() {
    for (const jobId of pollingIntervals.keys()) {
      stopPolling(jobId);
    }
    if (scraperAdapter) {
      scraperAdapter.destroy();
      scraperAdapter = null;
    }
  },
};

export default ScrapingJobManager;