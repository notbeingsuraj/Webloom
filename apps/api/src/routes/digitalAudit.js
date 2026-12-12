import express from 'express';
import DigitalAuditService from '../services/DigitalAuditService.js';
import BusinessResearchService from '../services/BusinessResearchService.js';
import BusinessDataExtractor from '../services/BusinessDataExtractor.js';
import WebsiteAuditService, { crawlWebsite, listWebsiteAuditHistory } from '../services/WebsiteAuditService.js';

const router = express.Router();

// Bounded same-origin site crawl with locally persisted snapshots.
router.post('/website/crawl', async (req, res) => {
  try {
    const { websiteUrl, maxPages } = req.body || {};
    if (typeof websiteUrl !== 'string' || !websiteUrl.trim()) return res.status(400).json({ success: false, error: 'websiteUrl is required', code: 'MISSING_INPUT' });
    const data = await crawlWebsite(websiteUrl.trim(), { maxPages });
    return res.status(201).json({ success: true, data });
  } catch (error) {
    return res.status(error.statusCode || 502).json({ success: false, error: error.code || 'WEBSITE_CRAWL_FAILED', message: error.statusCode && error.statusCode < 500 ? error.message : 'The website could not be crawled safely.' });
  }
});

router.get('/website/history', async (req, res) => {
  try {
    const websiteUrl = req.query.websiteUrl;
    if (typeof websiteUrl !== 'string' || !websiteUrl.trim()) return res.status(400).json({ success: false, error: 'websiteUrl query parameter is required', code: 'MISSING_INPUT' });
    const data = await listWebsiteAuditHistory(websiteUrl.trim(), req.query.limit);
    return res.json({ success: true, data });
  } catch (error) {
    return res.status(error.statusCode || 502).json({ success: false, error: error.code || 'WEBSITE_AUDIT_HISTORY_FAILED', message: error.statusCode && error.statusCode < 500 ? error.message : 'Audit history could not be loaded.' });
  }
});

// Deterministic first-page audit. The service enforces outbound URL and DNS safety.
router.post('/website', async (req, res) => {
  try {
    const { websiteUrl } = req.body || {};
    if (typeof websiteUrl !== 'string' || !websiteUrl.trim()) return res.status(400).json({ success: false, error: 'websiteUrl is required', code: 'MISSING_INPUT' });
    const data = await WebsiteAuditService.audit(websiteUrl.trim());
    return res.json({ success: true, data });
  } catch (error) {
    return res.status(error.statusCode || 502).json({ success: false, error: error.code || 'WEBSITE_AUDIT_FAILED', message: error.statusCode && error.statusCode < 500 ? error.message : 'The website could not be audited safely. Check the URL and try again.' });
  }
});

/**
 * POST /api/digital-audit
 * Perform digital audit on business data
 * 
 * Body: { businessData: object }
 * Returns: Digital audit results
 */
router.post('/', async (req, res, next) => {
  try {
    const { businessData } = req.body;
    
    if (!businessData) {
      return res.status(400).json({ 
        error: 'businessData is required' 
      });
    }

    const audit = await DigitalAuditService.auditDigitalPresence(businessData);

    res.json({
      success: true,
      data: audit,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/digital-audit/extract-and-audit
 * Extract business data from URL and perform digital audit in one call
 * 
 * Body: { googleMapsUrl: string }
 * Returns: Digital audit results with business data
 */
router.post('/extract-and-audit', async (req, res, next) => {
  try {
    const { googleMapsUrl } = req.body;
    
    if (!googleMapsUrl) {
      return res.status(400).json({ 
        error: 'googleMapsUrl is required' 
      });
    }

    // First extract business data
    const extractedData = await BusinessDataExtractor.extractFromGoogleMapsUrl(googleMapsUrl);
    const businessData = await BusinessResearchService.extractBusinessIntelligence(extractedData);
    
    // Then perform digital audit
    const audit = await DigitalAuditService.auditDigitalPresence(businessData);

    res.json({
      success: true,
      data: {
        businessData,
        audit,
      },
    });
  } catch (error) {
    next(error);
  }
});

export default router;