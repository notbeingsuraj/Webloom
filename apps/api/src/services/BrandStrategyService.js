import AIService from './AIService.js';
import { buildBrandStrategyPrompt } from '../prompts/brandStrategy.js';
import CanonicalBusinessProfileService from './CanonicalBusinessProfileService.js';
import { buildBrandStrategyContext, normalizeBrandStrategy } from './BrandStrategyOutput.js';

/**
 * Brand Strategy Service
 * Analyzes normalized business data to determine commercial and branding DNA
 */

class BrandStrategyService {
  async generateBrandDNA(normalizedBusinessData, options = {}) {
    const startTime = Date.now();
    const canonical = CanonicalBusinessProfileService.fromEntityData({
      record: normalizedBusinessData,
    });

    if (!canonical.identity.name) {
      throw new Error('Valid normalized business data is required');
    }

    const context = buildBrandStrategyContext(normalizedBusinessData, canonical);
    const prompt = buildBrandStrategyPrompt(context);
    const systemPrompt = [
      'You are a senior brand strategist for local businesses.',
      'Return one complete JSON object only. No markdown fences or commentary.',
      'Use only supplied facts for business identity and verified trust signals.',
      'Clearly distinguish evidence from strategic inference.',
      'Do not invent certifications, awards, years in business, services, prices, or competitive claims.',
      'Only return trust signals that appear in evidence.verifiedTrustSignals; otherwise return an empty array.',
      'Only mark a competitive advantage verified when its evidence is explicitly present in evidence.facts.',
      'Only list services.core when they appear in business.services; put unverified ideas under services.suggested.',
      'If evidence is unavailable, use null or an empty array.',
      'Keep every section concise. Prefer 1-3 useful items over long generic lists.',
      'Required fields: businessIdentity, audience.primary.segment, customerIntent, painPoints,',
      'purchaseTriggers, services.core, competitiveAdvantages, trustSignals, brandPersonality,',
      'toneOfVoice, visualDirection, positioning.statement, websiteObjectives,',
      'conversionStrategy.primaryCTA, strategicRecommendations, confidence.',
    ].join(' ');

    let brandStrategy = null;
    let generationError = null;
    let generationAttempts = 0;

    // Use one bounded generation attempt. A second full model call after a schema
    // failure doubles latency and still cannot guarantee valid output. Invalid
    // or unavailable model output falls back to the evidence-constrained baseline.
    for (let attempt = 1; attempt <= 1; attempt += 1) {
      generationAttempts = attempt;
      try {
        const raw = await AIService.generate({
          prompt: attempt === 1
            ? prompt
            : `${prompt}\n\nREPAIR REQUIREMENT: Your previous response was incomplete or invalid. Return a complete JSON object now. Ensure audience.primary.segment, positioning.statement, and conversionStrategy.primaryCTA.text/action are non-empty. Keep arrays concise and include every required top-level section.`,
          model: 'reasoning',
          schema: true,
          temperature: 0.2,
          maxTokens: 3000,
          // Keep brand strategy bounded: extraction and deterministic review analytics
          // must remain usable even when the NVIDIA reasoning endpoint is slow.
          totalBudgetMs: 90000,
        attemptTimeoutMs: 6000,
          systemPrompt,
        });

        brandStrategy = normalizeBrandStrategy(raw, canonical, context);
        this.validateBrandStrategy(brandStrategy);
        generationError = null;
        break;
      } catch (error) {
        generationError = error;
        const attemptErrors = Array.isArray(error?.attempts)
          ? error.attempts.map((item) => item.error || item.category)
          : [];
        const isOutputFailure =
          error?.category === 'INVALID_RESPONSE' ||
          error?.category === 'INVALID_SCHEMA' ||
          attemptErrors.some((category) => category === 'INVALID_RESPONSE' || category === 'INVALID_SCHEMA') ||
          /^Business DNA output/.test(error?.message || '');

        if (attempt === 1 && isOutputFailure) {
          console.warn('[BrandStrategy] Model output invalid; retrying once with bounded repair prompt.', {
            category: error?.category || attemptErrors[0] || 'OUTPUT_VALIDATION',
            provider: error?.provider || 'nvidia',
          });
          continue;
        }

        const safeMessage = error?.safeMessage || error?.message || 'Business DNA generation failed';
        console.error('[BrandStrategy] Business DNA generation failed:', JSON.stringify({
          category: attemptErrors.at(-1) || error?.category || 'UNKNOWN',
          provider: error?.provider || 'nvidia',
          model: error?.model || null,
          httpStatus: error?.httpStatus ?? null,
          message: String(safeMessage).slice(0, 240),
        }));
        try {
          await AIService.logAICall({
            requestId: options.requestId || null,
            businessId: options.businessId || null,
            model: 'reasoning',
            promptVersion: 'brand-strategy-v2',
            tokens: null,
            latency: Date.now() - startTime,
            error: String(safeMessage).slice(0, 240),
          });
        } catch (telemetryError) {
          console.warn('[BrandStrategy] Failed-call telemetry write failed:', telemetryError?.message || 'unknown error');
        }
        // A provider outage must not erase the entire Business DNA panel.
        // Return a clearly labelled, evidence-constrained baseline so the lead
        // remains useful while the AI-generated strategy can be retried later.
        return this.buildDeterministicFallback(context, canonical, normalizedBusinessData, {
          latency: Date.now() - startTime,
          generationAttempts,
          reason: String(safeMessage).slice(0, 240),
        });
      }
    }

    if (!brandStrategy) {
      return this.buildDeterministicFallback(context, canonical, normalizedBusinessData, {
        latency: Date.now() - startTime,
        generationAttempts,
        reason: 'AI returned no usable Business DNA result',
      });
    }

    const latency = Date.now() - startTime;
    try {
      await AIService.logAICall({
        requestId: options.requestId || null,
        businessId: options.businessId || null,
        model: 'reasoning',
        promptVersion: 'brand-strategy-v2',
        tokens: null,
        latency,
        error: null,
      });
    } catch (telemetryError) {
      // Telemetry must never turn a successfully generated DNA into a failure.
      console.warn('[BrandStrategy] AI call telemetry write failed:', telemetryError?.message || 'unknown error');
    }

    return {
      ...brandStrategy,
      metadata: {
        generatedAt: new Date().toISOString(),
        version: 'v2',
        latency,
        generationAttempts,
        sourceDataQuality: this.assessDataQuality(normalizedBusinessData),
      },
    };
  }

  buildDeterministicFallback(context, canonical, normalizedBusinessData, { latency = 0, generationAttempts = 0, reason = 'AI unavailable' } = {}) {
    const business = context.business || {};
    const name = business.name || canonical.identity.name || 'This business';
    const category = business.category || canonical.business.category || 'local business';
    const city = business.city || canonical.identity.addressComponents?.city || 'its local market';
    const knownServices = Array.isArray(business.services) ? business.services : [];
    const serviceItems = knownServices.map((service) => ({
      service,
      description: 'Listed in the available business profile.',
      verified: false,
    }));
    const hasWebsite = Boolean(business.website);
    const rating = context.reputation?.rating;
    const reviewCount = context.reputation?.reviewCount;

    return {
      businessIdentity: {
        name,
        category,
        subcategory: null,
        businessModel: 'unknown',
        stage: 'unknown',
        essence: `${name} is a ${category} business serving customers in ${city}.`,
      },
      audience: {
        primary: {
          segment: `People in ${city} actively looking for ${category} products or services.`,
          demographics: { ageRange: null, income: null, location: city },
          psychographics: { values: ['relevance', 'quality', 'convenience'], lifestyle: null },
          confidence: 0.35,
        },
        secondary: [],
      },
      customerIntent: [{ intent: `Compare and enquire about ${category} offerings.`, urgency: 'medium', frequency: 'as_needed' }],
      painPoints: [
        { pain: 'Unclear product or service information before contacting the business.', severity: 'medium', source: 'inferred' },
        { pain: 'Difficulty comparing options, availability, and value.', severity: 'medium', source: 'inferred' },
      ],
      purchaseTriggers: [
        { trigger: 'Clear product or service details and transparent enquiry path.', type: 'practical', strength: 'moderate' },
      ],
      services: {
        core: serviceItems,
        highValue: [],
        suggested: knownServices.length ? [] : [{ service: `Publish a clear ${category} catalogue`, rationale: 'The available profile does not contain a verified service list.', confidence: 0.35 }],
      },
      competitiveAdvantages: [],
      trustSignals: [],
      brandPersonality: {
        primary: ['reliable', 'helpful', 'clear'],
        secondary: ['approachable'],
        avoid: ['unsupported superlatives', 'unverified superiority claims'],
        archetype: null,
      },
      toneOfVoice: {
        characteristics: ['clear', 'informative', 'professional'],
        doUse: ['specific product details', 'plain explanations', 'verifiable claims'],
        dontUse: ['guaranteed outcomes', 'unsubstantiated claims'],
        formality: 'professional',
      },
      visualDirection: {
        mood: 'Clean, product-led, and easy to navigate.',
        colorPalette: { primary: 'neutral charcoal', secondary: 'warm white', reasoning: 'A restrained palette keeps attention on products and business information.' },
        imagery: { style: 'authentic product and storefront photography', subjects: ['actual products', 'store interior', 'real business location'], avoid: ['generic stock imagery presented as the business'] },
        typography: { style: 'modern', reasoning: 'Prioritise legibility and clear product information.' },
      },
      positioning: {
        statement: `For customers in ${city} looking for ${category}, ${name} is a local business offering its listed products and services. Specific differentiators require further evidence.`,
        differentiation: 'Not established from the available evidence.',
        pricePosition: 'unknown',
        marketPosition: 'unknown',
      },
      websiteObjectives: [
        { objective: 'Make products, services, location, and contact details easy to find.', priority: 'primary', metrics: ['enquiry clicks', 'contact conversions'] },
        { objective: 'Present verifiable reputation and business information.', priority: 'secondary', metrics: ['engagement with trust information'] },
      ],
      conversionStrategy: {
        primaryCTA: { action: 'contact_business', text: 'Enquire now', reasoning: 'A direct enquiry is appropriate when inventory and pricing are not confirmed.', placement: ['header', 'product or service sections', 'contact section'] },
        secondaryCTA: { action: 'view_location', text: 'Get directions', reasoning: 'Supports customers evaluating a local business.' },
        microConversions: [{ action: 'view_products_or_services', purpose: 'Help visitors assess relevance before enquiring.' }],
      },
      marketResearch: {
        marketScope: {
          category,
          geography: { city, state: context.business?.state || null, country: context.business?.country || null },
          marketSize: 'not_estimated',
          marketShare: 'not_estimated',
          scopeNote: 'No independent market-size, competitor, pricing, or search-demand dataset was available.',
        },
        demandSignals: [
          ...(rating != null && reviewCount != null ? [{
            signal: 'Public review activity',
            observation: `Observed aggregate rating ${rating}/5 across ${reviewCount} reviews.`,
            evidence: 'Business profile reputation fields',
            classification: 'observed',
            confidence: 0.5,
            businessImplication: 'Use review themes and review velocity to identify customer priorities; aggregate rating alone does not establish market demand.',
          }] : []),
          ...(context.reputation?.themes || []).slice(0, 5).map((theme) => ({
            signal: 'Customer review theme',
            observation: String(theme),
            evidence: 'Available review-theme extraction',
            classification: 'observed',
            confidence: 0.35,
            businessImplication: 'Validate whether this theme is a recurring purchase driver before changing positioning.',
          })),
        ],
        competitorArchetypes: [],
        positioningGaps: [],
        opportunityHypotheses: [{
          opportunity: 'Build a comparable local competitor set and benchmark service breadth, public pricing, reputation, and conversion paths.',
          targetSegment: `Customers comparing ${category} providers in ${city}`,
          rationale: 'Competitor-level evidence is currently missing, so differentiation cannot be established reliably.',
          validationMetric: 'At least five comparable competitors with source-backed fields',
          effort: 'medium',
          potentialImpact: 'high',
          confidence: 0.3,
        }],
        researchQuestions: [
          'Which three to five businesses compete for the same customer and geography?',
          'What services and price ranges are publicly listed by those competitors?',
          'Which customer review themes recur across the local competitor set?',
          'Which acquisition channels generate qualified enquiries?',
        ],
        dataGaps: ['Competitor set', 'Current local pricing', 'Search demand and keyword volume', 'Review samples and review velocity', 'Customer conversion data'],
        confidence: 0.25,
        status: 'deterministic_research_baseline',
      },
      strategicRecommendations: [
        { recommendation: 'Publish a structured catalogue with current descriptions, availability, and pricing where appropriate.', category: 'digital', impact: 'high', effort: 'medium' },
        { recommendation: 'Make phone, address, opening hours, and enquiry actions consistent across public profiles.', category: 'marketing', impact: 'medium', effort: 'low' },
        ...(hasWebsite ? [] : [{ recommendation: 'Create a mobile-friendly website that presents the catalogue and captures enquiries.', category: 'digital', impact: 'high', effort: 'medium' }]),
        ...(rating != null && reviewCount != null ? [{ recommendation: `Show the observed rating (${rating}/5 across ${reviewCount} aggregate reviews) with its source and retrieval date.`, category: 'marketing', impact: 'medium', effort: 'low' }] : []),
      ],
      confidence: {
        overall: 0.35,
        notes: 'Deterministic fallback generated from available business facts. Audience and strategy suggestions are hypotheses, not AI-validated findings.',
      },
      metadata: {
        generatedAt: new Date().toISOString(),
        version: 'v2',
        mode: 'deterministic_fallback',
        degraded: true,
        latency,
        generationAttempts,
        fallbackReason: reason,
        sourceDataQuality: this.assessDataQuality(normalizedBusinessData),
      },
    };
  }

  validateBrandStrategy(strategy) {
    if (!strategy || typeof strategy !== 'object' || Array.isArray(strategy)) {
      throw new Error('Business DNA output must be a JSON object');
    }
    const requiredObjects = ['businessIdentity', 'audience', 'services', 'brandPersonality', 'positioning', 'conversionStrategy'];
    for (const field of requiredObjects) {
      if (!strategy[field] || typeof strategy[field] !== 'object' || Array.isArray(strategy[field])) {
        throw new Error(`Business DNA output is missing required object: ${field}`);
      }
    }
    if (!strategy.audience.primary?.segment) throw new Error('Business DNA output is missing primary audience segment');
    if (!strategy.positioning.statement) throw new Error('Business DNA output is missing positioning statement');
    if (!strategy.conversionStrategy.primaryCTA?.text || !strategy.conversionStrategy.primaryCTA?.action) {
      throw new Error('Business DNA output is missing a usable primary CTA');
    }
    if (!Array.isArray(strategy.services.core)) throw new Error('Business DNA output has invalid services.core');
    for (const field of ['customerIntent', 'painPoints', 'purchaseTriggers', 'competitiveAdvantages', 'trustSignals', 'websiteObjectives', 'strategicRecommendations']) {
      if (!Array.isArray(strategy[field])) throw new Error(`Business DNA output has invalid ${field}`);
    }
    return true;
  }

  assessDataQuality(data) {
    let score = 0;
    let maxScore = 0;

    // P1.5: Business identity/contact/location fields come from the canonical
    // projection layer. Analysis-specific metadata (trustSignals, facts) remains
    // on the source data.
    const canonical = CanonicalBusinessProfileService.fromEntityData({ record: data });
    const checks = [
      { field: canonical.identity.name, weight: 10 },
      { field: canonical.business.category, weight: 8 },
      { field: canonical.business.description, weight: 7 },
      { field: canonical.identity.address, weight: 6 },
      { field: canonical.identity.phone, weight: 5 },
      { field: canonical.identity.website, weight: 5 },
      { field: data.trustSignals?.length > 0, weight: 8 },
      { field: canonical.business.services?.length > 0, weight: 7 },
      { field: data.facts?.length > 0, weight: 6 },
    ];

    checks.forEach(check => {
      maxScore += check.weight;
      if (check.field) score += check.weight;
    });

    const percentage = (score / maxScore) * 100;

    return {
      score: Math.round(percentage),
      rating: percentage >= 80 ? 'excellent' : 
              percentage >= 60 ? 'good' : 
              percentage >= 40 ? 'fair' : 'poor',
      missingData: data.unknowns || [],
    };
  }

  extractKeyInsights(brandStrategy) {
    return {
      targetAudience: brandStrategy.audience.primary.segment,
      positioning: brandStrategy.positioning.statement,
      primaryCTA: brandStrategy.conversionStrategy.primaryCTA.text,
      topCompetitiveAdvantages: brandStrategy.competitiveAdvantages
        .filter(a => a.verified)
        .slice(0, 3)
        .map(a => a.advantage),
      brandPersonality: brandStrategy.brandPersonality.primary,
      confidence: brandStrategy.confidence?.overall || null,
    };
  }

  calculateOpportunityScore(brandStrategy, normalizedData) {
    let score = 0;

    // Digital presence gap (0-30 points)
    if (!normalizedData.digitalPresence?.hasWebsite) {
      score += 30;
    } else {
      score += 10;
    }

    // Trust signals strength (0-25 points)
    const verifiedTrustSignals = brandStrategy.trustSignals.filter(t => t.verified);
    if (verifiedTrustSignals.length >= 3) score += 25;
    else if (verifiedTrustSignals.length >= 2) score += 15;
    else score += 5;

    // Competitive advantages (0-20 points)
    const strongAdvantages = brandStrategy.competitiveAdvantages.filter(a => a.verified);
    score += Math.min(strongAdvantages.length * 5, 20);

    // Business maturity (0-15 points)
    const reviewCount = normalizedData.trustSignals?.find(t => t.type === 'review_count')?.value || 0;
    if (reviewCount > 100) score += 15;
    else if (reviewCount > 50) score += 10;
    else if (reviewCount > 20) score += 5;

    // High-value services (0-10 points)
    score += Math.min(brandStrategy.services.highValue?.length * 3, 10);

    return Math.min(Math.round(score), 100);
  }

  determinePriority(opportunityScore) {
    if (opportunityScore >= 80) return 'critical';
    if (opportunityScore >= 60) return 'high';
    if (opportunityScore >= 40) return 'medium';
    return 'low';
  }
}

export default new BrandStrategyService();
