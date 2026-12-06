import express from 'express';
import { ScrapingJobManager } from '../services/ScrapingJobManager.js';
import { SCRAPING_JOB_STATUS, SCRAPING_ERROR_CODES, ScrapingError, ScrapingValidationError } from '../scraping/ScrapingErrors.js';

const router = express.Router();

/**
 * POST /api/scraping/jobs
 * Submit a new scraping job
 * 
 * Body: { queries: string[], config?: ScrapingConfig }
 * Returns: { jobId, status, queries, config, createdAt, ... }
 */
router.post('/jobs', async (req, res, next) => {
  try {
    const { queries, config = {} } = req.body;
    
    if (!queries || !Array.isArray(queries) || queries.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'queries array is required',
        code: SCRAPING_ERROR_CODES.MISSING_QUERIES,
        category: 'USER_INPUT_ERROR',
      });
    }
    
    // Validate each query
    for (let i = 0; i < queries.length; i++) {
      const query = queries[i];
      if (typeof query !== 'string' || query.trim().length === 0) {
        return res.status(400).json({
          success: false,
          error: `Query at index ${i} must be a non-empty string`,
          code: SCRAPING_ERROR_CODES.INVALID_QUERY,
          category: 'USER_INPUT_ERROR',
        });
      }
    }
    
    // Validate config
    const validatedConfig = {
      depth: Math.min(Math.max(parseInt(config.depth) || 1, 1), 10),
      maxResults: Math.min(Math.max(parseInt(config.maxResults) || 100, 1), 500),
      emailExtraction: Boolean(config.emailExtraction),
      extraReviews: Boolean(config.extraReviews),
      fastMode: Boolean(config.fastMode),
      concurrency: Math.min(Math.max(parseInt(config.concurrency) || 2, 1), 5),
      ...config,
    };
    
    const job = await ScrapingJobManager.createJob(queries, validatedConfig);
    
    res.status(202).json({
      success: true,
      job,
    });
  } catch (error) {
    if (error instanceof ScrapingValidationError) {
      return res.status(400).json({
        success: false,
        error: error.message,
        code: error.code,
        category: 'USER_INPUT_ERROR',
        field: error.field,
      });
    }
    if (error instanceof ScrapingError) {
      return res.status(503).json({
        success: false,
        error: error.message,
        code: error.code,
        category: 'PROVIDER_UNAVAILABLE',
        details: error.details,
      });
    }
    next(error);
  }
});

/**
 * GET /api/scraping/jobs
 * List all scraping jobs with optional filters
 * 
 * Query: status, limit, offset
 * Returns: { jobs, total, limit, offset }
 */
router.get('/jobs', async (req, res, next) => {
  try {
    const filters = {
      status: req.query.status,
      limit: Math.min(parseInt(req.query.limit) || 50, 200),
      offset: Math.max(parseInt(req.query.offset) || 0, 0),
    };
    
    const result = await ScrapingJobManager.listJobs(filters);
    
    res.json({
      success: true,
      ...result,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/scraping/jobs/:id
 * Get job status and details
 * 
 * Returns: Full job object with status, progress, results (if completed)
 */
router.get('/jobs/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    const job = await ScrapingJobManager.getJobWithSync(id);
    
    if (!job) {
      return res.status(404).json({
        success: false,
        error: 'Job not found',
        code: SCRAPING_ERROR_CODES.JOB_NOT_FOUND,
        category: 'NOT_FOUND',
      });
    }
    
    res.json({
      success: true,
      job,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * DELETE /api/scraping/jobs/:id
 * Cancel a running job
 * 
 * Returns: { success: true, job }
 */
router.delete('/jobs/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    const job = await ScrapingJobManager.cancelJob(id);
    
    res.json({
      success: true,
      job,
    });
  } catch (error) {
    if (error instanceof ScrapingError) {
      const statusCode = error.code === SCRAPING_ERROR_CODES.JOB_NOT_FOUND ? 404 : 400;
      return res.status(statusCode).json({
        success: false,
        error: error.message,
        code: error.code,
        category: error.code === SCRAPING_ERROR_CODES.JOB_NOT_FOUND ? 'NOT_FOUND' : 'USER_INPUT_ERROR',
      });
    }
    next(error);
  }
});

/**
 * POST /api/scraping/jobs/:id/retry
 * Retry a failed/partial/cancelled job
 * 
 * Returns: { success: true, job }
 */
router.post('/jobs/:id/retry', async (req, res, next) => {
  try {
    const { id } = req.params;
    const job = await ScrapingJobManager.retryJob(id);
    
    res.json({
      success: true,
      job,
    });
  } catch (error) {
    if (error instanceof ScrapingError) {
      const statusCode = error.code === SCRAPING_ERROR_CODES.JOB_NOT_FOUND ? 404 : 400;
      return res.status(statusCode).json({
        success: false,
        error: error.message,
        code: error.code,
        category: error.code === SCRAPING_ERROR_CODES.JOB_NOT_FOUND ? 'NOT_FOUND' : 'USER_INPUT_ERROR',
      });
    }
    next(error);
  }
});

/**
 * GET /api/scraping/health
 * Check scraper worker health
 * 
 * Returns: { healthy, status, enabled, ... }
 */
router.get('/health', async (req, res, next) => {
  try {
    const health = await ScrapingJobManager.healthCheck();
    
    res.json({
      success: true,
      ...health,
      enabled: true,
    });
  } catch (error) {
    res.json({
      success: false,
      healthy: false,
      status: 'error',
      error: error.message,
    });
  }
});

/**
 * GET /api/scraping/metrics
 * Get scraper worker metrics
 * 
 * Returns: Worker metrics
 */
router.get('/metrics', async (req, res, next) => {
  try {
    const metrics = await ScrapingJobManager.getMetrics();
    
    res.json({
      success: true,
      metrics,
    });
  } catch (error) {
    next(error);
  }
});

export default router;