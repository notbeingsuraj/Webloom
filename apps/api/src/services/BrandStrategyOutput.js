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
      trustSignals: compactList(data?.trustSignals, 12),
      unknowns: compactList(data?.unknowns, 12),
    },
    digitalPresence: {
      websiteKnown: Boolean(identity.website),
      website: asText(identity.website),
      socialProfiles: Object.keys(data?.digitalPresence?.socialProfiles || {}).slice(0, 8),
    },
  };

  // A hard ceiling prevents unusually large source payloads from consuming the
  // model context window. Trim only low-priority evidence, never identity.
  while (JSON.stringify(context).length > 18000 && context.evidence.facts.length) {
    context.evidence.facts.pop();
  }
  while (JSON.stringify(context).length > 18000 && context.evidence.trustSignals.length) {
    context.evidence.trustSignals.pop();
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

export function normalizeBrandStrategy(raw, canonical) {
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
      core: Array.isArray(services.core) ? services.core : [],
      highValue: Array.isArray(services.highValue) ? services.highValue : [],
      suggested: Array.isArray(services.suggested) ? services.suggested : [],
    },
    competitiveAdvantages: Array.isArray(raw.competitiveAdvantages) ? raw.competitiveAdvantages : [],
    // The prompt requests verified trust signals only. Enforce that boundary
    // in code instead of trusting a model-generated boolean.
    trustSignals: (Array.isArray(raw.trustSignals) ? raw.trustSignals : [])
      .filter((signal) => signal && typeof signal === 'object' && signal.verified === true),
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
    confidence: {
      ...(raw.confidence && typeof raw.confidence === 'object' ? raw.confidence : {}),
      overall: Number.isFinite(raw.confidence?.overall) && raw.confidence.overall >= 0 && raw.confidence.overall <= 1
        ? raw.confidence.overall : null,
    },
  };
}
