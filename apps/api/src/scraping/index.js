/**
 * Scraping Module — local-first Google Maps scraper integration.
 * The official gosom CLI is executed as a native process; no Docker/API worker.
 */
import LocalGoogleMapsScraperAdapter from './LocalGoogleMapsScraperAdapter.js';
import { ScrapingJobManager } from './ScrapingJobManager.js';
import { ScrapingResultNormalizer } from './ScrapingResultNormalizer.js';
import { ScrapingHealthMonitor } from './ScrapingHealthMonitor.js';
import { GoogleMapsUrlParser } from './GoogleMapsUrlParser.js';
import {
  SCRAPING_JOB_STATUS,
  SCRAPING_ERROR_CODES,
  ScrapingError,
  ScrapingJobError,
  ScrapingValidationError,
} from './ScrapingErrors.js';

// Keep the existing import name so the research pipeline uses the native CLI.
const GoogleMapsScraperAdapter = LocalGoogleMapsScraperAdapter;

export {
  GoogleMapsScraperAdapter,
  LocalGoogleMapsScraperAdapter,
  ScrapingJobManager,
  ScrapingResultNormalizer,
  ScrapingHealthMonitor,
  GoogleMapsUrlParser,
  SCRAPING_JOB_STATUS,
  SCRAPING_ERROR_CODES,
  ScrapingError,
  ScrapingJobError,
  ScrapingValidationError,
};

export default {
  GoogleMapsScraperAdapter,
  LocalGoogleMapsScraperAdapter,
  ScrapingJobManager,
  ScrapingResultNormalizer,
  ScrapingHealthMonitor,
  GoogleMapsUrlParser,
  SCRAPING_JOB_STATUS,
  SCRAPING_ERROR_CODES,
  ScrapingError,
  ScrapingJobError,
  ScrapingValidationError,
};
