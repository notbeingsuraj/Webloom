/**
 * Input shaping and output validation for Business DNA.
 *
 * Keep the model context bounded and factual. Large provider traces and raw
 * review payloads add tokens without improving the strategic analysis.
 */

const asText = (value) => typeof value === 'string' && value.trim() ? value.trim() : null;

function compactList(value, limit = 16) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, limit).map((item) => {
    if (typeof item === 'string') return item.trim() || null;
    if (!item || typeof item !== 'object') return null;
    return item.claim || item.name || item.service || item.theme || item.signal || item.value || null;
  }).filter(Boolean);
}

export function buildBrandStrategyContext(data, canonical) {
  const identity = canonical?.identity || {};
  const business = canonical?.business || {};
  const reputation = canonical?.reputation || {};
  const rawReputation = data?.reputation || {};

  const context = {
    business: {
      name: asText(identity.name),
      category: asText(business.category),
      description: asText(business.description),
      address: asText(identity.address),
      city: asText(identity.addressComponents?.city),
      state: asText(identity.addressComponents?.state),
      country: asText(identity.addressComponents?.country),
      phone: asText(identity.phone),
      website: asText(identity.website),
      services: compactList(business.services || data?.services, 20),
      openingHours: business.hours || null,
    },
    reputation: {
      rating: reputation.rating ?? data?.rating ?? rawReputation.rating ?? null,
      reviewCount: reputation.reviewCount ?? data?.reviewCount ?? rawReputation.reviewCount ?? null,
      summary: asText(rawReputation.reviewSummary || data?.reviewSummary),
      themes: compactList(rawReputation.themes || data?.reviewThemes, 8),
      sentiment: rawReputation.sentiment?.label || null,
    },
    evidence: {
      facts: compactList(data?.facts, 20),
      verifiedTrustSignals: (Array.isArray(data?.trustSignals) ? data.trustSignals : [])
        .filter((signal) => signal && typeof signal === 'object' && (signal.verified === true || signal.verification === 'verified'))
        .slice(0, 12)
        .map((signal) => ({ signal: signal.signal || signal.type || signal.value || null, value: signal.value ?? null, source: signal.source || null }))
        .filter((signal) => signal.signal || signal.value),
      unknowns: compactList(data?.unknowns, 12),
    },
    digitalPresence: {
      websiteKnown: Boolean(identity.website),
      website: asText(identity.website),
      socialProfiles: Object.keys(data?.digitalPresence?.socialProfiles || {}).slice(0, 8),
    },
    // Explicitly scoped market context. This is a research brief, not a source
    // of market-size facts; unsupported TAM/share/pricing claims are forbidden.
    marketContext: {
      category: asText(business.category),
      geography: {
        city: asText(identity.addressComponents?.city),
        state: asText(identity.addressComponents?.state),
        country: asText(identity.addressComponents?.country),
      },
      observedDemandSignals: {
        rating: reputation.rating ?? data?.rating ?? rawReputation.rating ?? null,
        reviewCount: reputation.reviewCount ?? data?.reviewCount ?? rawReputation.reviewCount ?? null,
        reviewThemes: compactList(rawReputation.themes || data?.reviewThemes, 8),
        sentiment: rawReputation.sentiment?.label || null,
      },
      knownServices: compactList(business.services || data?.services, 20),
      evidenceFacts: compactList(data?.facts, 20),
      knownUnknowns: compactList(data?.unknowns, 12),
    },
  };

  // A hard ceiling prevents unusually large source payloads from consuming the
  // model context window. Trim only low-priority evidence, never identity.
  while (JSON.stringify(context).length > 18000 && context.evidence.facts.length) {
    context.evidence.facts.pop();
  }
  while (JSON.stringify(context).length > 18000 && context.evidence.verifiedTrustSignals.length) {
    context.evidence.verifiedTrustSignals.pop();
  }
  while (JSON.stringify(context).length > 18000 && context.reputation.themes.length) {
    context.reputation.themes.pop();
  }

  return context;
}

function requireObject(value, field) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`Business DNA output is missing a valid ${field} object`);
  }
  return value;
}

function requireString(value, field) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`Business DNA output is missing ${field}`);
  }
  return value.trim();
}

export function normalizeBrandStrategy(raw, canonical, context = {}) {
  requireObject(raw, 'root');
  const identity = requireObject(raw.businessIdentity, 'businessIdentity');
  const audience = requireObject(raw.audience, 'audience');
  const primaryAudience = typeof audience.primary === 'string'
    ? { segment: audience.primary }
    : requireObject(audience.primary, 'audience.primary');
  const segment = requireString(primaryAudience.segment, 'audience.primary.segment');

  const services = raw.services && typeof raw.services === 'object' && !Array.isArray(raw.services)
    ? raw.services : {};
  const conversion = requireObject(raw.conversionStrategy, 'conversionStrategy');
  const primaryCTA = requireObject(conversion.primaryCTA, 'conversionStrategy.primaryCTA');
  const positioning = requireObject(raw.positioning, 'positioning');
  const positioningStatement = requireString(positioning.statement, 'positioning.statement');
  const canonicalIdentity = canonical?.identity || {};
  const canonicalBusiness = canonical?.business || {};

  // Names and categories are factual identity fields: use the canonical
  // projection rather than allowing a generated answer to rename the business.
  return {
    ...raw,
    businessIdentity: {
      ...identity,
      name: asText(canonicalIdentity.name) || asText(identity.name),
      category: asText(canonicalBusiness.category) || asText(identity.category),
    },
    audience: { ...audience, primary: { ...primaryAudience, segment } },
    customerIntent: Array.isArray(raw.customerIntent) ? raw.customerIntent : [],
    painPoints: Array.isArray(raw.painPoints) ? raw.painPoints : [],
    purchaseTriggers: Array.isArray(raw.purchaseTriggers) ? raw.purchaseTriggers : [],
    services: {
      ...services,
      core: (Array.isArray(services.core) ? services.core : []).filter((item) => {
        const claim = String(typeof item === 'string' ? item : item?.service || '').toLowerCase().trim();
        return claim && (context.business?.services || []).some((known) => String(known).toLowerCase().trim() === claim);
      }),
      highValue: Array.isArray(services.highValue) ? services.highValue : [],
      suggested: Array.isArray(services.suggested) ? services.suggested : [],
    },
    competitiveAdvantages: (Array.isArray(raw.competitiveAdvantages) ? raw.competitiveAdvantages : [])
      .map((advantage) => {
        const item = typeof advantage === 'string' ? { advantage } : (advantage || {});
        const evidence = asText(item.evidence);
        const knownFacts = (context.evidence?.facts || []).map((fact) => String(fact).toLowerCase());
        const grounded = Boolean(evidence && evidence.length >= 12 && knownFacts.some((fact) => fact.includes(evidence.toLowerCase())));
        return { ...item, verified: item.verified === true && grounded };
      }),
    // Only preserve model-labelled verified trust signals when they match an
    // independently verified input observation. A model cannot certify itself.
    trustSignals: (Array.isArray(raw.trustSignals) ? raw.trustSignals : [])
      .filter((signal) => {
        if (!signal || typeof signal !== 'object' || signal.verified !== true) return false;
        const claim = String(signal.signal || signal.type || '').toLowerCase().trim();
        const value = String(signal.value ?? '').toLowerCase().trim();
        if (!claim && !value) return false;
        return (context.evidence?.verifiedTrustSignals || []).some((known) => {
          const knownSignal = String(known.signal || known.type || '').toLowerCase().trim();
          const knownValue = String(known.value ?? '').toLowerCase().trim();
          const signalMatches = !knownSignal || claim === knownSignal || claim.includes(knownSignal);
          const valueMatches = !knownValue || value === knownValue;
          return Boolean((knownSignal || knownValue) && signalMatches && valueMatches);
        });
      }),
    brandPersonality: {
      ...(raw.brandPersonality && typeof raw.brandPersonality === 'object' ? raw.brandPersonality : {}),
      primary: Array.isArray(raw.brandPersonality?.primary) ? raw.brandPersonality.primary : [],
      secondary: Array.isArray(raw.brandPersonality?.secondary) ? raw.brandPersonality.secondary : [],
      avoid: Array.isArray(raw.brandPersonality?.avoid) ? raw.brandPersonality.avoid : [],
    },
    toneOfVoice: {
      ...(raw.toneOfVoice && typeof raw.toneOfVoice === 'object' ? raw.toneOfVoice : {}),
      characteristics: Array.isArray(raw.toneOfVoice?.characteristics) ? raw.toneOfVoice.characteristics : [],
      doUse: Array.isArray(raw.toneOfVoice?.doUse) ? raw.toneOfVoice.doUse : [],
      dontUse: Array.isArray(raw.toneOfVoice?.dontUse) ? raw.toneOfVoice.dontUse : [],
    },
    visualDirection: raw.visualDirection && typeof raw.visualDirection === 'object' ? raw.visualDirection : {},
    positioning: { ...positioning, statement: positioningStatement },
    websiteObjectives: Array.isArray(raw.websiteObjectives) ? raw.websiteObjectives : [],
    conversionStrategy: {
      ...conversion,
      primaryCTA: {
        ...primaryCTA,
        text: asText(primaryCTA.text) || asText(primaryCTA.action),
        action: asText(primaryCTA.action) || asText(primaryCTA.text),
      },
    },
    strategicRecommendations: Array.isArray(raw.strategicRecommendations) ? raw.strategicRecommendations : [],
    marketResearch: raw.marketResearch && typeof raw.marketResearch === 'object'
      ? {
          ...raw.marketResearch,
          demandSignals: Array.isArray(raw.marketResearch.demandSignals) ? raw.marketResearch.demandSignals : [],
          competitorArchetypes: Array.isArray(raw.marketResearch.competitorArchetypes) ? raw.marketResearch.competitorArchetypes : [],
          positioningGaps: Array.isArray(raw.marketResearch.positioningGaps) ? raw.marketResearch.positioningGaps : [],
          opportunityHypotheses: Array.isArray(raw.marketResearch.opportunityHypotheses) ? raw.marketResearch.opportunityHypotheses : [],
          researchQuestions: Array.isArray(raw.marketResearch.researchQuestions) ? raw.marketResearch.researchQuestions : [],
          dataGaps: Array.isArray(raw.marketResearch.dataGaps) ? raw.marketResearch.dataGaps : [],
        }
      : {
          marketScope: {
            category: context.marketContext?.category || null,
            geography: context.marketContext?.geography || {},
            marketSize: 'not_estimated',
            marketShare: 'not_estimated',
          },
          demandSignals: [],
          competitorArchetypes: [],
          positioningGaps: [],
          opportunityHypotheses: [],
          researchQuestions: ['Collect a comparable local competitor set and current pricing before estimating market size or share.'],
          dataGaps: ['No independent competitor, keyword-volume, pricing, or market-size dataset was supplied.'],
          confidence: 0.2,
          status: 'insufficient_external_market_evidence',
        },
    confidence: {
      ...(raw.confidence && typeof raw.confidence === 'object' ? raw.confidence : {}),
      overall: Number.isFinite(raw.confidence?.overall) && raw.confidence.overall >= 0 && raw.confidence.overall <= 1
        ? raw.confidence.overall : null,
    },
  };
}
