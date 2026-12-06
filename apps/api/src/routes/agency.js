/**
 * Agency API Routes
 * - API key management (admin create, agency view)
 * - Agency dashboard: leads, analyses, website specs
 * - Bulk operations for agencies
 */
import express from 'express';
import { v4 as uuidv4 } from 'uuid';
import { requireApiKey, createApiKey, revokeApiKey, listApiKeys } from '../middleware/apiKeyAuth.js';
import { initializeDatabase, getRawDb } from '../db/client.js';
import { leadCache as leadsCache } from '../routes/leads.js';

const router = express.Router();

/**
 * POST /api/agency/api-keys (Admin only - create API key for agency)
 * Body: { agencyName, tier?: 'pilot'|'growth'|'enterprise' }
 * Returns: { key, agencyId, tier }
 */
router.post('/api-keys', async (req, res, next) => {
  try {
    const { agencyName, tier = 'pilot' } = req.body;
    if (!agencyName) {
      return res.status(400).json({ success: false, error: 'agencyName is required' });
    }
    const result = await createApiKey(agencyName, tier);
    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/agency/api-keys (Agency authenticated - list own keys)
 * Requires valid API key
 */
router.get('/api-keys', requireApiKey, async (req, res, next) => {
  try {
    const keys = await listApiKeys(req.agency.agency_id);
    // Don't return full hashes
    const safeKeys = keys.map(k => ({
      keyPreview: `wl_****${k.key_hash.slice(-8)}`,
      tier: k.tier,
      rateLimit: k.rate_limit,
      createdAt: k.created_at,
      lastUsedAt: k.last_used_at,
      revokedAt: k.revoked_at,
    }));
    res.json({ success: true, data: safeKeys });
  } catch (error) {
    next(error);
  }
});

/**
 * DELETE /api/agency/api-keys/:keyHash (Agency authenticated - revoke own key)
 */
router.delete('/api-keys/:keyHash', requireApiKey, async (req, res, next) => {
  try {
    const { keyHash } = req.params;
    // Verify ownership
    const keys = await listApiKeys(req.agency.agency_id);
    const ownsKey = keys.some(k => k.key_hash === keyHash);
    if (!ownsKey) {
      return res.status(403).json({ success: false, error: 'Not authorized to revoke this key' });
    }
    await revokeApiKey(keyHash);
    res.json({ success: true, message: 'API key revoked' });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/agency/dashboard (Agency authenticated - dashboard stats)
 */
router.get('/dashboard', requireApiKey, async (req, res, next) => {
  try {
    // In a real multi-tenant system, leads would be scoped to agency
    // For pilot, return all leads (single-tenant)
    const leads = Array.from(leadsCache.values());
    
    const stats = {
      totalLeads: leads.length,
      highPriority: leads.filter(l => l.opportunityScore?.priority === 'high').length,
      mediumPriority: leads.filter(l => l.opportunityScore?.priority === 'medium').length,
      lowPriority: leads.filter(l => l.opportunityScore?.priority === 'low').length,
      websitesGenerated: leads.filter(l => l.generatedWebsite).length,
      contacted: leads.filter(l => l.status === 'contacted' || l.status === 'won').length,
      won: leads.filter(l => l.status === 'won').length,
      thisMonth: leads.filter(l => {
        const created = new Date(l.createdAt);
        const now = new Date();
        return created.getMonth() === now.getMonth() && created.getFullYear() === now.getFullYear();
      }).length,
    };
    
    res.json({ success: true, data: { stats, agency: req.agency } });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/agency/leads (Agency authenticated - paginated lead list)
 * Query: page, limit, status, priority
 */
router.get('/leads', requireApiKey, async (req, res, next) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const status = req.query.status;
    const priority = req.query.priority;
    
    let leads = Array.from(leadsCache.values());
    
    if (status) {
      leads = leads.filter(l => l.status === status);
    }
    if (priority) {
      leads = leads.filter(l => l.opportunityScore?.priority === priority);
    }
    
    leads.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    
    const total = leads.length;
    const start = (page - 1) * limit;
    const paginatedLeads = leads.slice(start, start + limit);
    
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
      hasWebsiteSpec: !!lead.generatedWebsite,
      hasBrandDNA: !!lead.analysis?.brandDNA,
    }));
    
    res.json({
      success: true,
      data: minimalLeads,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/agency/leads/:id (Agency authenticated - full lead detail)
 */
router.get('/leads/:id', requireApiKey, async (req, res, next) => {
  try {
    const { id } = req.params;
    const lead = leadsCache.get(id);
    
    if (!lead) {
      return res.status(404).json({ success: false, error: 'Lead not found' });
    }
    
    res.json({ success: true, data: lead });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/agency/leads/bulk-analyze (Agency authenticated - analyze multiple URLs)
 * Body: { urls: string[], customInstructions?: string }
 * Returns: { results: [{ url, leadId, success, error }], summary }
 */
router.post('/leads/bulk-analyze', requireApiKey, async (req, res, next) => {
  try {
    const { urls, customInstructions } = req.body;
    
    if (!urls || !Array.isArray(urls) || urls.length === 0) {
      return res.status(400).json({ success: false, error: 'urls array is required' });
    }
    
    if (urls.length > 50) {
      return res.status(400).json({ success: false, error: 'Maximum 50 URLs per bulk request' });
    }
    
    // Import the extraction service
    const { default: BusinessResearchService } = await import('../services/BusinessResearchService.js');
    const { default: BrandStrategyService } = await import('../services/BrandStrategyService.js');
    const { default: DigitalAuditService } = await import('../services/DigitalAuditService.js');
    const { default: CanonicalBusinessProfileService } = await import('../services/CanonicalBusinessProfileService.js');
    const { default: LeadWebsiteSpecService } = await import('../services/LeadWebsiteSpecService.js');
    const { v4: uuidv4 } = await import('uuid');
    
    const results = [];
    let successCount = 0;
    let failCount = 0;
    
    for (const googleMapsUrl of urls) {
      try {
        // Validate URL
        const { default: BusinessDataExtractor } = await import('../services/BusinessDataExtractor.js');
        if (!BusinessDataExtractor.validateGoogleMapsUrl(googleMapsUrl)) {
          results.push({ url: googleMapsUrl, success: false, error: 'Invalid Google Maps URL' });
          failCount++;
          continue;
        }
        
        // Extract business intelligence
        const extracted = await BusinessResearchService.extractBusinessIntelligenceWithProviders({ googleMapsUrl });
        const businessData = extracted.intelligence;
        
        // Generate brand DNA
        let brandDNA = null;
        try {
          brandDNA = await BrandStrategyService.generateBrandDNA(businessData);
        } catch (e) {
          console.error('[bulk] Brand DNA failed:', e.message);
        }
        
        // Generate digital audit
        let audit = null;
        try {
          audit = await DigitalAuditService.auditDigitalPresence(businessData);
        } catch (e) {
          console.error('[bulk] Digital audit failed:', e.message);
        }
        
        const canonical = CanonicalBusinessProfileService.fromEntityData({ record: businessData });
        
        // Create lead
        const leadId = uuidv4();
        const lead = {
          _id: leadId,
          leadName: canonical.identity.name || null,
          internalNotes: '',
          customInstructions: customInstructions || '',
          status: 'new',
          source: { googleMapsUrl, extractedAt: new Date().toISOString() },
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
            metrics: {
              trustSignals: businessData.trustSignals ?? null,
              facts: businessData.facts ?? null,
              unknowns: businessData.unknowns ?? null,
              digitalPresence: businessData.digitalPresence ?? null,
              positioning: businessData.positioning ?? null,
              source: businessData.source ?? null,
            },
            brandDNA,
            audit,
            extractedAt: new Date().toISOString(),
          },
          opportunityScore: {
            total: Math.round((audit?.overallScore || 0) * 10),
            priority: audit?.overallScore >= 7 ? 'high' : audit?.overallScore >= 4 ? 'medium' : 'low',
            status: audit ? 'complete' : 'preliminary',
          },
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        
        leadsCache.set(leadId, lead);
        // Note: persistLead not available here, but cache works for pilot
        
        results.push({ url: googleMapsUrl, leadId, success: true });
        successCount++;
        
      } catch (error) {
        results.push({ url: googleMapsUrl, success: false, error: error.message });
        failCount++;
      }
    }
    
    res.json({ 
      success: true, 
      data: { 
        results, 
        summary: { total: urls.length, success: successCount, failed: failCount } 
      } 
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/agency/leads/:id/website-spec (Agency authenticated - generate website spec)
 */
router.post('/leads/:id/website-spec', requireApiKey, async (req, res, next) => {
  try {
    const { id } = req.params;
    const lead = leadsCache.get(id);
    
    if (!lead) {
      return res.status(404).json({ success: false, error: 'Lead not found' });
    }
    
    const { default: LeadWebsiteSpecService } = await import('../services/LeadWebsiteSpecService.js');
    const { default: CanonicalBusinessProfileService } = await import('../services/CanonicalBusinessProfileService.js');
    
    const businessData = lead.analysis?.businessData;
    const brandDNA = lead.analysis?.brandDNA ?? null;
    const audit = lead.analysis?.audit ?? null;
    
    if (!businessData) {
      return res.status(400).json({ success: false, error: 'No business data available' });
    }
    
    const canonical = CanonicalBusinessProfileService.fromEntityData({ record: businessData });
    if (!canonical.identity.name) {
      return res.status(400).json({ success: false, error: 'Business identity missing' });
    }
    
    const result = await LeadWebsiteSpecService.generate(businessData, brandDNA, audit);
    
    lead.generatedWebsite = result;
    lead.updatedAt = new Date().toISOString();
    leadsCache.set(id, lead);
    
    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/agency/leads/:id/export (Agency authenticated - export lead as JSON for delivery)
 */
router.get('/leads/:id/export', requireApiKey, async (req, res, next) => {
  try {
    const { id } = req.params;
    const lead = leadsCache.get(id);
    
    if (!lead) {
      return res.status(404).json({ success: false, error: 'Lead not found' });
    }
    
    // Create a clean export object
    const exportData = {
      lead: {
        id: lead._id,
        businessName: lead.businessName,
        businessCategory: lead.businessCategory,
        location: lead.location,
        contact: lead.contact,
        businessData: lead.businessData,
        analysis: lead.analysis,
        opportunityScore: lead.opportunityScore,
        generatedWebsite: lead.generatedWebsite,
        createdAt: lead.createdAt,
      },
      exportedAt: new Date().toISOString(),
      exportedBy: req.agency.agency_name,
    };
    
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="${lead.businessName || 'lead'}-${id}.json"`);
    res.send(JSON.stringify(exportData, null, 2));
  } catch (error) {
    next(error);
  }
});

export default router;