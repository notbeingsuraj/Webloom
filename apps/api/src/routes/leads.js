
import express from 'express';
import { v4 as uuidv4 } from 'uuid';
import BusinessDataExtractor from '../services/BusinessDataExtractor.js';
import BusinessResearchService from '../services/BusinessResearchService.js';
import BrandStrategyService from '../services/BrandStrategyService.js';
import DigitalAuditService from '../services/DigitalAuditService.js';
import CanonicalBusinessProfileService from '../services/CanonicalBusinessProfileService.js';
import ReviewIntelligenceService from '../services/ReviewIntelligenceService.js';
import { localStore } from '../storage/LocalFileStore.js';

const router = express.Router();
export const leadCache = new Map();

async function ensureLeadStore() {
  await localStore.initialize();
  const savedLeads = await localStore.listJSON('leads');
  for (const lead of savedLeads) {
    if (lead && typeof lead._id === 'string') leadCache.set(lead._id, lead);
  }
  console.log(`[leads] Loaded ${leadCache.size} lead(s) from local files`);
}

export async function persistLead(lead) {
  if (!lead?._id) throw new Error('Cannot persist a lead without an ID');
  await localStore.writeJSON(`leads/${lead._id}.json`, lead);
  const business = lead.analysis?.businessData;
  if (business) {
    const observedAt = lead.analysis?.refreshedAt || lead.analysis?.extractedAt || lead.source?.extractedAt || lead.createdAt || new Date().toISOString();
    const snapshotName = String(observedAt).replace(/[:.]/g, '-');
    await localStore.writeJSON(`businesses/${lead._id}/history/${snapshotName}.json`, {
      businessId: lead._id, businessName: lead.businessName || null,
      category: lead.businessCategory || null, location: lead.location || null,
      rating: lead.businessData?.rating ?? null, reviewCount: lead.businessData?.reviewCount ?? null,
      capturedAt: observedAt, source: lead.source || null, evidence: business.facts || [],
      analysis: lead.analysis || null
    });
    await localStore.writeJSON(`businesses/${lead._id}/profile.json`, {
      id: lead._id, name: lead.businessName || null, category: lead.businessCategory || null,
      location: lead.location || null, contact: lead.contact || null, businessData: lead.businessData || null,
      updatedAt: lead.updatedAt || observedAt
    });
    const businesses = {};
    const locations = {};
    for (const saved of leadCache.values()) {
      const category = saved.businessCategory || saved.analysis?.businessData?.identity?.category || 'Uncategorized';
      const location = saved.location?.city || saved.location?.address || 'Unknown location';
      businesses[category] = (businesses[category] || 0) + 1;
      locations[location] = (locations[location] || 0) + 1;
    }
    await localStore.writeJSON(`markets/snapshots/${snapshotName}.json`, {
      capturedAt: observedAt, totalBusinesses: leadCache.size, businesses, locations,
      source: 'local_webloom_research_records'
    });
  }
}

async function removeLead(id) {
  await localStore.delete(`leads/${id}.json`);
  await localStore.delete(`businesses/${id}`);
}

await ensureLeadStore();

/**
 * POST /api/leads
 * Create a new lead from a Google Maps URL
 * 
 * Body: { googleMapsUrl, leadName?, internalNotes?, customInstructions? }
 * Returns: Full lead object with business analysis, brand DNA, digital audit
 */
router.post('/', async (req, res, next) => {
  const requestStartTime = Date.now();
  const requestStartIso = new Date(requestStartTime).toISOString();
  const phaseTimings = {};
  let phaseStartedAt = requestStartTime;
  const markPhase = (name) => {
    const now = Date.now();
    phaseTimings[name] = now - phaseStartedAt;
    phaseStartedAt = now;
  };
  try {
    const { googleMapsUrl, leadName, internalNotes, customInstructions, forceRefresh } = req.body;
    
    if (!googleMapsUrl) {
      return res.status(400).json({ 
        error: 'googleMapsUrl is required' 
      });
    }

    // Validate URL format
    const isValid = BusinessDataExtractor.validateGoogleMapsUrl(googleMapsUrl);
    if (!isValid) {
      return res.status(400).json({ 
        error: 'Invalid Google Maps URL format',
        code: 'INVALID_URL'
      });
    }

    console.log('[leads] analysis start', {
      requestId: req.headers['x-request-id'] || null,
      method: 'POST',
      url: '/api/leads',
      requestStartTime: requestStartIso,
      googleMapsUrl,
      forceRefresh,
    });

    // Extract business data with optional forceRefresh
    let extractedData = null;
    let extractionTrace = null;
    try {
      const result = await BusinessResearchService.extractBusinessIntelligenceWithProviders({
        googleMapsUrl,
        forceRefresh,
      });
      extractedData = result.intelligence;
      extractionTrace = result.provider || null;
      markPhase('research');
    } catch (extractError) {
      // Fall back to the direct extractor so the route still attempts a result
      // when the orchestrated path throws (it should not, but be resilient).
      console.error('[leads] Orchestrated extraction failed, falling back:', extractError?.message || String(extractError));
      extractedData = await BusinessDataExtractor.extractFromGoogleMapsUrl(googleMapsUrl, { forceRefresh });
      markPhase('research_fallback');
    }

    // Provider chain returned nothing usable → surface a structured
    // provider-unavailable result instead of persisting an empty lead.
    //
    // IMPORTANT: 503 must be reserved for GENUINE provider outages — not for a
    // successful Geoapify search that simply found no nearby candidate. Under
    // P1.7, selectBestRecord() may legitimately reject every candidate (all
    // farther than 0.35° from the URL's authoritative coordinates), leaving the
    // geoapify trace as the raw 'success' status while producing zero enriched
    // fields. The URL itself is still deterministic evidence: a /place/ URL
    // carries the business name and authoritative coordinates, which is a
    // usable lead even when enrichment providers yield nothing.
    const PROVIDER_DOWN_STATUSES = new Set([
      'not_configured',
      'provider_unavailable',
      'authentication_failed',
      'auth_failed',
      'rate_limited',
      'quota_exhausted',
      'timeout',
      'network_error',
      'internal_failure',
    ]);
    const geoStatus = extractionTrace?.geoapify;
    const providerDown = geoStatus && PROVIDER_DOWN_STATUSES.has(geoStatus);

    // Deterministic identity carried by the /place/ URL itself (name + coords).
    const hasUrlIdentity =
      !!extractedData?.identity?.name &&
      extractedData?.location?.coordinates?.lat != null &&
      extractedData?.location?.coordinates?.lng != null;

    const hasProviderEvidence = !!(
      extractedData?.contact?.phone ||
      extractedData?.contact?.website ||
      extractedData?.location?.address
    );

    const nothingUsable = providerDown && !hasUrlIdentity && !hasProviderEvidence;

    if (nothingUsable) {
      return res.status(503).json({
        success: false,
        error: 'provider_unavailable',
        message: 'Business provider temporarily unavailable. No business data was produced.',
        category: 'PROVIDER_UNAVAILABLE',
      });
    }

    // Transform to normalized BusinessProfile.
    // The orchestrated provider path already returns the full normalized
    // intelligence shape (identity/contact/location/source/facts/...) with the
    // provider trace in source.providers. Use it DIRECTLY — routing it through
    // extractBusinessIntelligence() would re-shape it via normalizeFlatProfile,
    // which drops identity because the orchestrated shape carries its source
    // metadata under `source`, not `metadata`.
    const businessData = extractedData.source?.providers
      ? extractedData
      : await BusinessResearchService.extractBusinessIntelligence(extractedData);
    markPhase('profile_projection');

    // Ensure every acquisition path receives the same deterministic review analysis.
    if (!businessData.reviewIntelligence) {
      businessData.reviewIntelligence = ReviewIntelligenceService.analyzeReviews(businessData.reviews || [], {
        overallRating: businessData.rating ?? businessData.reputation?.rating,
        overallReviewCount: businessData.reviewCount ?? businessData.reputation?.reviewCount,
      });
    }

    // Build Business DNA — optional additive enrichment. Extraction has already
    // succeeded (business is valid). If the AI brand-DNA step fails (e.g.
    // transient upstream timeout), we must NOT discard the successful
    // extraction or return HTTP 500. We surface an explicit failure state
    // instead, while keeping the valid business profile. This mirrors the
    // documented graceful-degradation behavior in routes/business.js.
    let brandDNA = null;
    let brandStrategyStatus = 'not_attempted';
    let brandStrategyError = null;
    try {
      brandDNA = await BrandStrategyService.generateBrandDNA(businessData);
      markPhase('brand_dna');
      brandStrategyStatus = brandDNA?.metadata?.mode === 'deterministic_fallback' ? 'degraded' : 'ok';
      if (brandStrategyStatus === 'degraded') {
        brandStrategyError = {
          category: 'AI_FALLBACK',
          message: brandDNA.metadata.fallbackReason || 'NVIDIA AI unavailable; deterministic Business DNA baseline returned.',
        };
      }
    } catch (brandError) {
      const safeMsg = String(brandError?.safeMessage || brandError?.message || 'Business DNA generation failed').slice(0, 240);
      brandStrategyError = {
        category: brandError?.attempts?.at?.(-1)?.error || brandError?.category || 'GENERATION_FAILED',
        message: safeMsg,
      };
      console.error('[leads] Brand DNA generation failed (extraction preserved):', brandStrategyError);
      brandStrategyStatus = 'failed';
      brandDNA = null;
    }

    // Perform digital audit — also optional enrichment. If the AI audit step
    // fails, degrade honestly: when a website is known to exist, report a
    // degraded audit (websiteExists true, categories "not scored"); only a
    // genuinely website-less business gets the deterministic no-website audit.
    // The previous fallback reported websiteExists:false even when the lead
    // had a website — the UI then contradicted itself (header "Visit site",
    // audit "No website").
    let audit;
    let auditStatus = 'ok';
    try {
      audit = await DigitalAuditService.auditDigitalPresence(businessData);
      markPhase('digital_audit');
    } catch (auditError) {
      markPhase('digital_audit');
      const safeMsg = auditError?.safeMessage || auditError?.message || 'unknown';
      console.error('[leads] Digital audit failed (non-fatal, extraction preserved):', safeMsg);
      auditStatus = 'failed';
      const canonicalForAudit = CanonicalBusinessProfileService.fromEntityData({ record: businessData });
      const hasWebsiteForAudit = !!canonicalForAudit.identity.website || !!businessData.digitalPresence?.website || !!businessData.contact?.website;
      audit = hasWebsiteForAudit
        ? DigitalAuditService.generateDegradedAudit(businessData)
        : DigitalAuditService.generateNoWebsiteAudit(businessData);
    }

    // P1.5: Project business data through the canonical read layer.
    // Canonical fields provide identity/contact/location/reputation.
    // Analysis-specific metadata (trustSignals, facts, unknowns, digitalPresence,
    // positioning) remains in analysis — it is not canonical business data.
    const canonical = CanonicalBusinessProfileService.fromEntityData({
      record: businessData,
    });

    // Create lead object
    const leadId = uuidv4();
    const lead = {
      _id: leadId,
      // P1.5: No synthetic identity fallback — null when no authoritative name.
      // P1.2 invariant: canonical identity never invents 'Unnamed Business'.
      leadName: leadName || canonical.identity.name || null,
      internalNotes: internalNotes || '',
      customInstructions: customInstructions || '',
      status: 'new',
      source: {
        googleMapsUrl,
        extractedAt: extractedData.metadata?.extractedAt || new Date().toISOString(),
        providerTrace: extractionTrace || {},
      },
      // P1.5: Business identity comes from canonical projection.
      businessName: canonical.identity.name,
      businessCategory: canonical.business.category,
      location: {
        address: canonical.identity.address || null,
        city: canonical.identity.addressComponents?.city || null,
        state: canonical.identity.addressComponents?.state || null,
        country: canonical.identity.addressComponents?.country || null,
        coordinates: canonical.identity.coordinates || null,
      },
      contact: {
        phone: canonical.identity.phone,
        email: canonical.business.email,
        website: canonical.identity.website,
      },
      // P1.5: Canonical business facts only. Analysis-specific metadata
      // (trustSignals, facts, unknowns) moves to analysis.metrics.
      // P1.9: reputation block carries rating, reviewCount, reviews,
      // reviewSummary, sentiment, themes, provenance, confidence, status.
      businessData: {
        rating: canonical.reputation.rating,
        reviewCount: canonical.reputation.reviewCount,
        services: canonical.business.services,
        openingHours: canonical.business.hours,
        reputation: canonical.reputation,
        reviews: canonical.reputation.reviews,
        reviewSummary: canonical.reputation.reviewSummary,
      },
      analysis: {
        businessData,
        // P1.5: analysis-specific metrics preserved separately from canonical business data.
        metrics: {
          trustSignals: businessData.trustSignals ?? null,
          facts: businessData.facts ?? null,
          unknowns: businessData.unknowns ?? null,
          digitalPresence: businessData.digitalPresence ?? null,
          positioning: businessData.positioning ?? null,
          reviewIntelligence: businessData.reviewIntelligence ?? null,
          source: businessData.source ?? null,
        },
        brandDNA,
        audit,
        brandStrategyStatus,
        brandStrategyError,
        auditStatus,
        enrichmentStatus: extractionTrace?.aiEnrichment !== false && brandStrategyStatus === 'ok' && auditStatus === 'ok' ? 'complete' : 'partial',
        scrapeStats: {
          source: extractionTrace?.googleMapsScraper || 'fallback_extraction',
          rating: canonical.reputation.rating ?? null,
          reviewCount: canonical.reputation.reviewCount ?? null,
          reviewSamples: Array.isArray(canonical.reputation.reviews) ? canonical.reputation.reviews.length : 0,
          hasPhone: Boolean(canonical.identity.phone),
          hasWebsite: Boolean(canonical.identity.website),
          hasAddress: Boolean(canonical.identity.address),
          hasHours: Boolean(canonical.business.hours && Object.keys(canonical.business.hours).length),
          availableFields: [
            canonical.identity.name,
            canonical.business.category,
            canonical.identity.address,
            canonical.identity.phone,
            canonical.identity.website,
            canonical.reputation.rating,
            canonical.reputation.reviewCount,
            canonical.business.hours,
          ].filter((value) => value !== null && value !== undefined && value !== '').length,
          totalFields: 8,
        },
        extractedAt: new Date().toISOString(),
      },
      // opportunityScore: audit.overallScore is a 0-10 scale (mean of 0-10
      // category scores). The frontend renders it /100, so convert to 0-100.
      // When the audit degraded/failed the score is not a real assessment —
      // mark it preliminary so the UI shows a truthful state.
      opportunityScore: {
        total: Math.round((audit.overallScore || 0) * 10),
        priority: audit.overallScore >= 7 ? 'high' : audit.overallScore >= 4 ? 'medium' : 'low',
        status: auditStatus === 'ok' ? 'complete' : 'preliminary',
        explanation: auditStatus === 'ok'
          ? 'Based on the completed digital audit.'
          : 'Preliminary score — the digital audit did not complete.',
      },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    leadCache.set(leadId, lead);
    await persistLead(lead);
    markPhase('persistence');

    const elapsedMs = Date.now() - requestStartTime;
    console.log('[leads] analysis complete', {
      requestId: req.headers['x-request-id'] || null,
      method: 'POST',
      url: '/api/leads',
      requestStartTime: requestStartIso,
      responseStatus: 201,
      elapsedMs,
      elapsed: `${(elapsedMs / 1000).toFixed(1)}s`,
      phaseTimingsMs: phaseTimings,
      researchTimingsMs: extractionTrace?.timingsMs || null,
      leadId,
      payloadShape: {
        keys: Object.keys(lead),
        hasId: !!lead._id,
        leadName: lead.leadName,
        hasAnalysis: !!lead.analysis,
        hasBrandDNA: !!lead.analysis?.brandDNA,
        hasAudit: !!lead.analysis?.audit,
        hasOpportunityScore: !!lead.opportunityScore,
      },
    });

    res.status(201).json({
      success: true,
      data: lead,
    });
  } catch (error) {
    const elapsedMs = Date.now() - requestStartTime;
    console.error('[leads] analysis failed', {
      requestId: req.headers['x-request-id'] || null,
      method: 'POST',
      url: '/api/leads',
      requestStartTime: requestStartIso,
      responseStatus: 'error',
      elapsedMs,
      elapsed: `${(elapsedMs / 1000).toFixed(1)}s`,
      error: error?.message || String(error),
    });
    next(error);
  }
});

/**
 * GET /api/leads/stats/dashboard
 * Dashboard statistics
 */
router.get('/stats/dashboard', (req, res, next) => {
  try {
    const leads = Array.from(leadCache.values());
    const totalLeads = leads.length;
    const highPriority = leads.filter(l => l.opportunityScore?.priority === 'high').length;
    const auditsCompleted = leads.filter(l => Boolean(l.analysis?.audit)).length;

    const contacted = leads.filter(l => l.status === 'contacted' || l.status === 'won').length;

    res.json({
      success: true,
      data: {
        totalLeads,
        highPriority,

        contacted,
      },
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/leads
 * List all leads with optional pagination
 * 
 * Query: page, limit, status
 * Returns: { leads: Lead[], pagination: {...} }
 */
router.get('/', (req, res, next) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const status = req.query.status;
    
    let leads = Array.from(leadCache.values());
    
    if (status) {
      leads = leads.filter(l => l.status === status);
    }
    
    // Sort by createdAt descending
    leads.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    
    const total = leads.length;
    const start = (page - 1) * limit;
    const paginatedLeads = leads.slice(start, start + limit);
    
    // Return minimal lead data for list view
    const minimalLeads = paginatedLeads.map(lead => ({
      _id: lead._id,
      businessName: lead.businessName,
      businessCategory: lead.businessCategory,
      status: lead.status,
      opportunityScore: lead.opportunityScore,
      location: lead.location,
      contact: lead.contact,
      businessData: lead.businessData,
      createdAt: lead.createdAt,
    }));

    res.json({
      success: true,
      data: minimalLeads,
      meta: {
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
      },
    });
  } catch (error) {
    next(error);
  }
});


/**
 * GET /api/leads/:id
 * Get full lead details by ID
 */
router.get('/:id', (req, res, next) => {
  try {
    const { id } = req.params;
    const lead = leadCache.get(id);
    
    if (!lead) {
      return res.status(404).json({ 
        error: 'Lead not found' 
      });
    }

    res.json({
      success: true,
      data: lead,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * PUT /api/leads/:id
 * Update lead (status, notes, etc.)
 */
router.put('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    const lead = leadCache.get(id);
    
    if (!lead) {
      return res.status(404).json({ 
        error: 'Lead not found' 
      });
    }

    const allowedUpdates = ['status', 'leadName', 'internalNotes', 'customInstructions'];
    const updates = Object.keys(req.body)
      .filter(key => allowedUpdates.includes(key))
      .reduce((obj, key) => {
        obj[key] = req.body[key];
        return obj;
      }, {});

    const updatedLead = { ...lead, ...updates, updatedAt: new Date().toISOString() };
    leadCache.set(id, updatedLead);
    await persistLead(updatedLead);

    res.json({
      success: true,
      data: updatedLead,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * DELETE /api/leads/:id
 * Delete a lead
 */
router.delete('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    
    if (!leadCache.has(id)) {
      return res.status(404).json({ 
        error: 'Lead not found' 
      });
    }

    leadCache.delete(id);
    await removeLead(id);

    res.json({
      success: true,
      message: 'Lead deleted successfully',
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/leads/:id/brand-dna
 * Regenerate the analysis for a lead: brand DNA + digital audit.
 *
 * This is the endpoint the "Refresh analysis" button calls. It re-runs the
 * full analysis enrichment (brand DNA, digital audit), persists the fresh
 * results onto the lead, and returns the COMPLETE updated lead so the
 * frontend can render from the response (not by guessing values).
 *
 * Failure handling:
 *   - Brand DNA failure → status 'failed', brandDNA null (lead preserved)
 *   - Audit failure → degraded/no-website audit (lead preserved)
 *   - HTTP 200 always returns the updated lead with truthful state flags
 */
router.post('/:id/brand-dna', async (req, res, next) => {
  try {
    const { id } = req.params;
    const lead = leadCache.get(id);
    
    if (!lead) {
      return res.status(404).json({ 
        error: 'Lead not found' 
      });
    }

    const businessData = lead.analysis.businessData;

    // Regenerate brand DNA (optional enrichment; failure is non-fatal).
    let brandDNA = null;
    let brandStrategyStatus = 'not_attempted';
    let brandStrategyError = null;
    try {
      brandDNA = await BrandStrategyService.generateBrandDNA(businessData);
      brandStrategyStatus = 'ok';
    } catch (brandError) {
      const safeMsg = String(brandError?.safeMessage || brandError?.message || 'Business DNA generation failed').slice(0, 240);
      brandStrategyError = {
        category: brandError?.attempts?.at?.(-1)?.error || brandError?.category || 'GENERATION_FAILED',
        message: safeMsg,
      };
      console.error('[leads] Refresh: brand DNA regeneration failed:', brandStrategyError);
      brandStrategyStatus = 'failed';
      brandDNA = null;
    }

    // Re-run digital audit with the same honest degradation as creation.
    let audit;
    let auditStatus = 'ok';
    try {
      audit = await DigitalAuditService.auditDigitalPresence(businessData);
    } catch (auditError) {
      const safeMsg = auditError?.safeMessage || auditError?.message || 'unknown';
      console.error('[leads] Refresh: digital audit failed (non-fatal):', safeMsg);
      auditStatus = 'failed';
      const canonicalForAudit = CanonicalBusinessProfileService.fromEntityData({ record: businessData });
      const hasWebsiteForAudit = !!canonicalForAudit.identity.website || !!businessData.digitalPresence?.website || !!businessData.contact?.website;
      audit = hasWebsiteForAudit
        ? DigitalAuditService.generateDegradedAudit(businessData)
        : DigitalAuditService.generateNoWebsiteAudit(businessData);
    }

    const canonical = CanonicalBusinessProfileService.fromEntityData({ record: businessData });

    // Persist the refreshed analysis onto the lead.
    lead.analysis.brandDNA = brandDNA;
    lead.analysis.brandStrategyStatus = brandStrategyStatus;
    lead.analysis.brandStrategyError = brandStrategyError;
    lead.analysis.audit = audit;
    lead.analysis.refreshedAt = new Date().toISOString();
    lead.contact = {
      phone: canonical.identity.phone,
      email: canonical.business.email,
      website: canonical.identity.website,
    };
    lead.businessData = {
      rating: canonical.reputation.rating,
      reviewCount: canonical.reputation.reviewCount,
      services: canonical.business.services,
      openingHours: canonical.business.hours,
      // P1.9: full reputation block survives lead refresh.
      reputation: canonical.reputation,
      reviews: canonical.reputation.reviews,
      reviewSummary: canonical.reputation.reviewSummary,
    };
    lead.opportunityScore = {
      total: Math.round((audit.overallScore || 0) * 10),
      priority: audit.overallScore >= 7 ? 'high' : audit.overallScore >= 4 ? 'medium' : 'low',
      status: auditStatus === 'ok' ? 'complete' : 'preliminary',
      explanation: auditStatus === 'ok'
        ? 'Based on the completed digital audit.'
        : 'Preliminary score — the digital audit did not complete.',
    };
    lead.updatedAt = new Date().toISOString();
    leadCache.set(id, lead);
    await persistLead(lead);

    res.json({
      success: true,
      data: lead,
    });
  } catch (error) {
    next(error);
  }
});

export default router;
