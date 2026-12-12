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

    // A single bounded repair attempt is useful for model output/shape failures.
    // Provider/auth/quota failures are not retried here; repeating those requests
    // cannot repair an unavailable NVIDIA endpoint or an exhausted account.
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      generationAttempts = attempt;
      try {
        const raw = await AIService.generate({
          prompt: attempt === 1
            ? prompt
            : `${prompt}\n\nREPAIR REQUIREMENT: Your previous response was incomplete or invalid. Return a complete JSON object now. Ensure audience.primary.segment, positioning.statement, and conversionStrategy.primaryCTA.text/action are non-empty. Keep arrays concise and include every required top-level section.`,
          model: 'reasoning',
          schema: true,
          temperature: 0.2,
          maxTokens: attempt === 1 ? 2600 : 1800,
          // Keep brand strategy bounded: extraction and deterministic review analytics
          // must remain usable even when the NVIDIA reasoning endpoint is slow.
          totalBudgetMs: attempt === 1 ? 30000 : 20000,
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
        throw error;
      }
    }

    if (!brandStrategy) throw generationError || new Error('Business DNA generation returned no usable result');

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
