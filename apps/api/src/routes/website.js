import express from 'express';
import WebsiteGenerationService from '../services/WebsiteGenerationService.js';
import BusinessResearchService from '../services/BusinessResearchService.js';
import BusinessDataExtractor from '../services/BusinessDataExtractor.js';
import GeneratedSiteManager from '../services/GeneratedSiteManager.js';
import CanonicalBusinessProfileService from '../services/CanonicalBusinessProfileService.js';
import fsp from 'node:fs/promises';
import path from 'node:path';

const router = express.Router();

/**
 * POST /api/business/generate
 * Generate a local website from a Google Maps URL or a previously analyzed business.
 *
 * Body:
 *   - googleMapsUrl: string (to analyze fresh)
 *   - business: object (pre-analyzed business intelligence; skips re-analysis)
 *   - options: { build, start } (default true)
 *
 * Returns: { success, website: { slug, path, port, url, status } }
 */
router.post('/generate', async (req, res, next) => {
  try {
    const { googleMapsUrl, business, options = {} } = req.body;

    let businessData = business;

    // If a URL is provided (and no pre-analyzed business), run the extraction pipeline first.
    if (!businessData && googleMapsUrl) {
      if (!BusinessDataExtractor.validateGoogleMapsUrl(googleMapsUrl)) {
        return res.status(400).json({ error: 'Invalid Google Maps URL format' });
      }

      const result = await BusinessResearchService.extractBusinessIntelligenceWithProviders({
        googleMapsUrl,
        name: req.body.name,
        city: req.body.city,
        state: req.body.state,
        country: req.body.country,
        latitude: req.body.latitude,
        longitude: req.body.longitude,
      });

      // P1.5: Validate canonical business identity — no synthetic identity.
      const providerCanonical = CanonicalBusinessProfileService.fromEntityData({
        record: result.intelligence,
      });
      if (!providerCanonical.identity.name) {
        return res.status(503).json({
          success: false,
          error: 'provider_unavailable',
          message: 'Could not extract business data from URL.',
        });
      }
      businessData = result.intelligence;
    }

    // P1.5: Validate canonical identity — reject if no authoritative name.
    const inputCanonical = CanonicalBusinessProfileService.fromEntityData({
      record: businessData,
    });
    if (!inputCanonical.identity.name) {
      return res.status(400).json({ error: 'googleMapsUrl or business object (with name) is required' });
    }

    // Generate the site using deterministic verified facts.
    // Optional AI strategy/copy/spec are best-effort; the service falls back to
    // deterministic design/copy/theme when they are unavailable (keeps v1 robust).
    const result = await WebsiteGenerationService.generate(businessData, {
      build: options.build !== false,
      start: options.start !== false,
      skipAIDesign: options.skipAIDesign === true,
    });

    res.json({ success: true, website: result });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/website/list
 * List all generated sites with status/port/url.
 */
router.get('/list', async (req, res, next) => {
  try {
    const sites = await WebsiteGenerationService.list();
    res.json({ success: true, sites });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/website/:slug/start
 * Start a previously generated site (build if needed, then serve).
 */
router.post('/:slug/start', async (req, res, next) => {
  try {
    const { slug } = req.params;
    const port = await GeneratedSiteManager.allocatePort(slug);
    const live = await GeneratedSiteManager.start(slug, port);
    res.json({ success: true, website: { slug, port: live.port, url: live.url, status: 'running' } });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/website/:slug/stop
 * Stop a running generated site.
 */
router.post('/:slug/stop', async (req, res, next) => {
  try {
    const { slug } = req.params;
    const result = await GeneratedSiteManager.stop(slug);
    res.json({ success: true, website: result });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/website/:slug/regenerate
 * Regenerate a site with controlled modes.
 * Modes: 'content' | 'design' | 'assets' | 'all' (default)
 */
router.post('/:slug/regenerate', async (req, res, next) => {
  try {
    const { slug } = req.params;
    const { 
      googleMapsUrl, 
      options = {}, 
      regenerateMode = 'all' 
    } = req.body;

    // Stop if running
    await GeneratedSiteManager.stop(slug);

    if (googleMapsUrl) {
      // Fresh generation from URL — full pipeline
      const extraction = await BusinessResearchService.extractBusinessIntelligenceWithProviders({ 
        googleMapsUrl,
        name: req.body.name,
        city: req.body.city,
        state: req.body.state,
        country: req.body.country,
        latitude: req.body.latitude,
        longitude: req.body.longitude,
      });
      const result = await WebsiteGenerationService.generate(extraction.intelligence, {
        build: options.build !== false,
        start: options.start !== false,
        regenerateMode: regenerateMode,
      });
      return res.json({ success: true, website: result });
    }

    // Regenerate from stored config with mode control
    const modeOptions = {
      build: options.build !== false,
      start: options.start !== false,
      regenerateMode,
      skipAIDesign: regenerateMode === 'content', // Preserve design
    };

    if (regenerateMode === 'design' || regenerateMode === 'all') {
      modeOptions.skipAIDesign = false;
    }
    if (regenerateMode === 'content') {
      modeOptions.skipAIDesign = true;
    }
    if (regenerateMode === 'assets') {
      modeOptions.skipAIDesign = true;
      // Assets only - would need asset generation service integration
    }

    await GeneratedSiteManager.runInstall(slug);
    await GeneratedSiteManager.runBuild(slug);
    const port = await GeneratedSiteManager.allocatePort(slug);
    const live = await GeneratedSiteManager.start(slug, port);
    res.json({ success: true, website: { slug, port: live.port, url: live.url, status: 'running' } });
  } catch (error) {
    next(error);
  }
});

/**
 * DELETE /api/website/:slug
 * Stop and permanently delete a generated site (removes directory + manifest).
 */
router.delete('/:slug', async (req, res, next) => {
  try {
    const { slug } = req.params;
    const result = await GeneratedSiteManager.remove(slug);
    res.json({ success: true, website: result });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/website/:slug/deployable-zip
 * Create a deployable ZIP of the built site (dist/ folder) for delivery.
 * Returns JSON with zipPath and size, and sets up a download endpoint.
 */
router.post('/:slug/deployable-zip', async (req, res, next) => {
  try {
    const { slug } = req.params;
    const result = await GeneratedSiteManager.createDeployableZip(slug);
    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/website/:slug/deployable-zip
 * Download the deployable ZIP file.
 */
router.get('/:slug/deployable-zip', async (req, res, next) => {
  try {
    const { slug } = req.params;
    const zipInfo = await GeneratedSiteManager.getDeployableZip(slug);
    if (!zipInfo.exists) {
      return res.status(404).json({ success: false, error: 'Deployable ZIP not found. Generate it first via POST.' });
    }
    res.setHeader('Content-Type', 'application/gzip');
    res.setHeader('Content-Disposition', `attachment; filename="${slug}-deployable.zip"`);
    res.setHeader('Content-Length', zipInfo.size);
    const fileStream = (await import('node:fs')).createReadStream(zipInfo.zipPath);
    fileStream.pipe(res);
  } catch (error) {
    next(error);
  }
});

export default router;