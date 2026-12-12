import AIService from './AIService.js';
import { buildBrandStrategyPrompt } from '../prompts/brandStrategy.js';
import CanonicalBusinessProfileService from './CanonicalBusinessProfileService.js';

/**
 * Brand Strategy Service
 * Analyzes normalized business data to determine commercial and branding DNA
 */

class BrandStrategyService {
  async generateBrandDNA(normalizedBusinessData, options = {}) {
    try {
      const startTime = Date.now();
      
      // P1.5: Validate using canonical projection — business identity must exist
      // in the canonical layer. The full intelligence shape is still passed to the
      // AI prompt builder for complete context (trustSignals, facts, unknowns, etc.).
      const canonical = CanonicalBusinessProfileService.fromEntityData({
        record: normalizedBusinessData,
      });
      if (!canonical.identity.name) {
        throw new Error('Valid normalized business data is required');
      }

      const prompt = buildBrandStrategyPrompt(normalizedBusinessData);
      
      const brandStrategy = await AIService.generate({
        prompt,
        model: 'reasoning',
        schema: true,
        temperature: 0.25,
        maxTokens: 7000,
        // Brand DNA is a long structured analysis. Allow up to 12 retries
        // inside a bounded twenty-minute operation budget.
        maxRetries: 12,
        totalBudgetMs: 1200000,
        systemPrompt: `You are a senior brand strategist and local-business growth consultant. Analyze the supplied business information. Your objective is to determine the commercial and branding DNA of the business. Return strict JSON following the structure with fields: businessIdentity, audience, audienceInsights, customerIntent, painPoints, purchaseTriggers, services, competitiveAdvantages, trustSignals, brandPersonality, toneOfVoice, visualDirection, positioning, websiteObjectives, conversionStrategy, strategicRecommendations, confidence. IMPORTANT: Return ONLY valid JSON. No markdown, no explanations, no extra text.`,
      });

      const latency = Date.now() - startTime;
      this.validateBrandStrategy(brandStrategy);

      await AIService.logAICall({
        requestId: options.requestId || null,
        businessId: options.businessId || null,
        model: 'reasoning',
        promptVersion: 'brand-strategy-v1',
        tokens: null,
        latency,
        error: null,
      });

      return {
        ...brandStrategy,
        metadata: {
          generatedAt: new Date().toISOString(),
          version: 'v1',
          latency,
          sourceDataQuality: this.assessDataQuality(normalizedBusinessData),
        },
      };
    } catch (error) {
      // Never log the raw error: axios errors carry `config.headers`, so this
      // line used to print the provider API key into the log on every failure.
      // The AIError taxonomy already summarizes the failure without secrets.
      const category = error?.category || error?.providerError?.category || 'UNKNOWN';
      console.error(
        `Brand strategy generation error [${category}]:`,
        error?.safeMessage || error?.message || 'unknown error',
        JSON.stringify({
          httpStatus: error?.httpStatus ?? null,
          provider: error?.provider ?? 'nvidia',
          model: error?.model ?? null,
          attempts: Array.isArray(error?.attempts)
            ? error.attempts.map((attempt) => ({
                category: attempt.error ?? attempt.category ?? 'UNKNOWN',
                httpStatus: attempt.httpStatus ?? null,
                latencyMs: attempt.latencyMs ?? null,
                message: attempt.safeMessage ?? null,
              }))
            : [],
        }),
      );

      try {
        await AIService.logAICall({
          requestId: options.requestId || null,
          businessId: options.businessId || null,
          model: 'reasoning',
          promptVersion: 'brand-strategy-v1',
          tokens: null,
          latency: null,
          error: error?.message,
        });
      } catch (loggingError) {
        console.warn('[BrandStrategy] Could not persist AI failure telemetry:', loggingError.message);
      }

      // Preserve the diagnosis. Flattening to a bare Error discarded the
      // category, the HTTP status and the per-provider attempt trail, which is
      // why "brand DNA is broken" could not be told apart from "the account is
      // out of credit" anywhere downstream.
      // Provider failure must not make the entire strategy workspace unusable.
      // Return a clearly-labelled, evidence-led baseline. It is not presented as
      // AI-verified and never invents demographics, revenue or competitors.
      try {
        const fallback = this.buildFallbackBrandDNA(normalizedBusinessData, error);
        this.validateBrandStrategy(fallback);
        return fallback;
      } catch (fallbackError) {
        console.error('[BrandStrategy] Evidence fallback failed:', fallbackError.message);
      }

      const failure = new Error(`Failed to generate brand strategy: ${error?.message || 'unknown error'}`);
      failure.name = error?.name || 'Error';
      failure.category = category;
      failure.provider = error?.provider || null;
      failure.model = error?.model || null;
      failure.httpStatus = error?.httpStatus ?? null;
      failure.operation = 'brand';
      if (error?.attempts) failure.attempts = error.attempts;
      if (error?.cause) failure.cause = error.cause;
      throw failure;
    }
  }

  buildFallbackBrandDNA(data, cause = null) {
    const canonical = CanonicalBusinessProfileService.fromEntityData({ record: data || {} });
    const name = canonical.identity.name || data?.businessName || data?.name || null;
    if (!name) throw new Error('Cannot create Brand DNA without a verified business name.');
    const category = canonical.business.category || data?.category || data?.businessCategory || 'local service business';
    const location = canonical.identity.address || data?.location?.city || data?.city || 'its local market';
    const rawServices = canonical.business.services || data?.services || [];
    const services = (Array.isArray(rawServices) ? rawServices : [])
      .map((item) => typeof item === 'string' ? item : item?.name || item?.service || item?.title)
      .filter(Boolean)
      .slice(0, 8);
    const trustSignals = (Array.isArray(data?.trustSignals) ? data.trustSignals : [])
      .filter((item) => item && (item.verified === true || item.provenance === 'VERIFIED'))
      .slice(0, 8)
      .map((item) => ({
        signal: item.label || item.signal || item.type || 'Public business signal',
        type: item.type || 'social_proof',
        value: item.value ?? null,
        verified: true,
        source: item.source || 'Existing verified business profile',
      }));
    const audienceByCategory = /restaurant|cafe|food|bakery|hotel|salon|spa|fitness|gym|clinic|dentist|doctor|retail|shop/i.test(category)
      ? 'Local consumers actively comparing trusted providers in the area'
      : 'People or organisations with an immediate need for this specialist service';
    const coreServices = services.map((service) => ({
      service,
      description: 'Listed in the supplied business profile.',
      verified: true,
    }));
    const fallback = {
      businessIdentity: {
        name, category, subcategory: null,
        businessModel: 'B2C',
        stage: 'undetermined',
        essence: name + ' operates in the ' + category + ' category in ' + location + '.',
      },
      audience: {
        primary: {
          segment: audienceByCategory,
          demographics: { ageRange: null, income: null, location },
          psychographics: {
            values: ['reliability', 'clear information', 'value for money'],
            lifestyle: 'Not established from available public business data.',
          },
          confidence: 0.42,
        },
        secondary: [],
      },
      audienceInsights: {
        prioritySegments: [
          { segment: audienceByCategory, need: 'Resolve the category-specific need with low perceived risk.', buyingSignal: 'Active local search and comparison behaviour.', priority: 'high', confidence: 0.42 },
          { segment: 'Repeat and referral customers', need: 'Consistent service quality and a reason to return.', buyingSignal: 'Repeat visits, recommendations or review mentions when available.', priority: 'medium', confidence: 0.35 },
        ],
        jobsToBeDone: ['Find a credible provider nearby', 'Understand service scope and expected value', 'Choose with confidence before contacting or visiting'],
        decisionFactors: ['Reputation and review quality', 'Service clarity', 'Convenience and location', 'Transparent pricing where published'],
        likelyObjections: ['Unclear pricing or service inclusions', 'Insufficient proof of quality', 'Unclear availability or response time'],
        acquisitionChannels: ['Google Business Profile and local search', 'A clear, mobile-friendly website', 'Customer reviews and referrals'],
        retentionLevers: ['Consistent service experience', 'Post-visit follow-up where consent exists', 'Relevant repeat-service reminders'],
        evidenceLimitations: 'Audience insights are hypotheses based on category and supplied profile data, not verified customer demographics or transaction records.',
      },
      customerIntent: [
        { intent: 'Compare providers and assess trust before choosing a service.', urgency: 'medium', frequency: 'one-time' },
        { intent: 'Confirm availability, service scope and expected value.', urgency: 'high', frequency: 'one-time' },
      ],
      painPoints: [
        { pain: 'Difficulty comparing providers when service details and pricing are unclear.', severity: 'medium', source: 'inferred' },
        { pain: 'Uncertainty about service quality before the first purchase.', severity: 'medium', source: 'inferred' },
      ],
      purchaseTriggers: [
        { trigger: 'A clear service offer supported by credible public proof.', type: 'practical', strength: 'moderate' },
        { trigger: 'Convenient access, clear availability and a simple enquiry path.', type: 'practical', strength: 'moderate' },
      ],
      services: {
        core: coreServices,
        highValue: [],
        suggested: [
          { service: 'Clearly packaged core service', rationale: 'Make the main offer, inclusions and next step easy to understand.', confidence: 0.55 },
          { service: 'Repeat-service or maintenance option', rationale: 'Consider only if the category naturally supports recurring demand.', confidence: 0.35 },
        ],
      },
      competitiveAdvantages: [],
      trustSignals,
      brandPersonality: {
        primary: ['reliable', 'helpful', 'professional'],
        secondary: ['approachable', 'practical'],
        avoid: ['unsupported superlatives', 'overpromising'],
        archetype: null,
      },
      toneOfVoice: {
        characteristics: ['clear', 'specific', 'reassuring'],
        doUse: ['Explain what is included', 'Use evidence-backed claims'],
        dontUse: ['Best in the city without proof', 'Guaranteed outcomes without evidence'],
        formality: 'professional',
      },
      visualDirection: {
        mood: 'Clear, credible and contemporary',
        colorPalette: { primary: 'deep navy or charcoal', secondary: 'warm neutral', reasoning: 'A restrained palette supports clarity and trust; final brand colours require owner approval.' },
        imagery: { style: 'Authentic service and team photography', subjects: ['real work', 'people delivering the service'], avoid: ['generic stock imagery presented as the business'] },
      },
      positioning: {
        statement: name + ' helps customers in ' + location + ' access ' + category + ' services with clear information and a dependable experience.',
        differentiation: 'A defensible point of difference cannot be confirmed from the currently available profile data.',
      },
      websiteObjectives: [
        { objective: 'Explain the core services and who they are for.', priority: 'high', metrics: ['service-page engagement', 'qualified enquiries'] },
        { objective: 'Build trust with verified reviews, credentials and real imagery.', priority: 'high', metrics: ['review engagement', 'contact conversion'] },
        { objective: 'Make the next step obvious on mobile.', priority: 'high', metrics: ['calls', 'directions', 'enquiry submissions'] },
      ],
      conversionStrategy: {
        primaryCTA: { text: 'Enquire about services', rationale: 'A low-friction next step for customers who need details before deciding.' },
        secondaryCTA: { text: 'View services', rationale: 'Helps comparison-stage visitors understand the offer.' },
      },
      strategicRecommendations: [
        { recommendation: 'Publish a concise service catalogue with inclusions, service areas and indicative pricing where possible.', category: 'offer clarity', impact: 'high', effort: 'medium' },
        { recommendation: 'Show verified reviews beside the services they relate to.', category: 'trust', impact: 'high', effort: 'low' },
        { recommendation: 'Create dedicated landing pages for the highest-demand services only after demand is evidenced.', category: 'acquisition', impact: 'medium', effort: 'medium' },
        { recommendation: 'Track calls, direction requests and qualified enquiries to identify which channels generate demand.', category: 'measurement', impact: 'high', effort: 'medium' },
      ],
      confidence: { overall: 0.4, rationale: 'Rule-based fallback generated from supplied business profile data; strategic hypotheses require validation.' },
      metadata: {
        generatedAt: new Date().toISOString(),
        version: 'v2-fallback',
        generationMode: 'evidence_fallback',
        providerFailure: { category: cause?.category || 'PROVIDER_UNAVAILABLE', httpStatus: cause?.httpStatus ?? null },
        latency: null,
        sourceDataQuality: this.assessDataQuality(data || {}),
        limitations: ['Not AI-generated', 'Audience traits are hypotheses', 'No financial or demographic facts were fabricated'],
      },
    };
    return fallback;
  }

  validateBrandStrategy(strategy) {
    const requiredFields = [
      'businessIdentity',
      'audience',
      'customerIntent',
      'painPoints',
      'services',
      'trustSignals',
      'brandPersonality',
      'positioning',
      'conversionStrategy',
    ];

    for (const field of requiredFields) {
      if (!strategy[field]) {
        throw new Error(`Missing required field: ${field}`);
      }
    }

    if (!strategy.audience.primary) throw new Error('Missing primary audience');
    if (!strategy.services.core || !Array.isArray(strategy.services.core)) {
      throw new Error('Invalid services structure');
    }
    if (!strategy.conversionStrategy.primaryCTA) throw new Error('Missing primary CTA');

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
