/**
 * Evidence-led business audit engine.
 *
 * Scores describe observable signals in the saved workspace, not private financial
 * performance or guaranteed future outcomes. Every factor carries its evidence and
 * missing-data limitations so the UI can distinguish facts from hypotheses.
 */
const clamp = (value, min = 0, max = 100) => Math.max(min, Math.min(max, value));
const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);
const asNumber = (value) => isNumber(value) ? value : (value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value)) ? Number(value) : null);
const clean = (value) => typeof value === 'string' && value.trim() ? value.trim() : null;

function dataFor(lead = {}) {
  const analysis = lead.analysis || {};
  const profile = analysis.businessData || {};
  const reputation = lead.businessData?.reputation || profile.reputation || {};
  const reviews = Array.isArray(reputation.reviews) ? reputation.reviews : Array.isArray(lead.businessData?.reviews) ? lead.businessData.reviews : Array.isArray(profile.reviews) ? profile.reviews : [];
  const rating = asNumber(lead.businessData?.rating ?? reputation.rating ?? profile.rating);
  const reviewCount = asNumber(lead.businessData?.reviewCount ?? reputation.reviewCount ?? profile.reviewCount);
  const website = clean(lead.contact?.website || profile.contact?.website || profile.identity?.website);
  const websiteKnownMissing = lead.websiteExists === false || lead.businessData?.websiteExists === false
    || profile.websiteExists === false || analysis.digitalPresence?.websiteStatus === 'not_found';
  const audit = analysis.audit || {};
  const brand = analysis.brandDNA || {};
  const themes = Array.isArray(reputation.themes) ? reputation.themes : [];
  const sentiment = reputation.sentiment || {};
  const positive = asNumber(sentiment.positive);
  const negative = asNumber(sentiment.negative);
  const neutral = asNumber(sentiment.neutral);
  const facts = Array.isArray(profile.facts) ? profile.facts : Array.isArray(lead.businessData?.facts) ? lead.businessData.facts : [];
  const unknowns = Array.isArray(profile.unknowns) ? profile.unknowns : Array.isArray(lead.businessData?.unknowns) ? lead.businessData.unknowns : [];
  return { analysis, profile, reputation, reviews, rating, reviewCount, website, websiteKnownMissing, audit, brand, themes, positive, negative, neutral, facts, unknowns };
}

function factor(name, score, status, evidence, limitations = []) {
  return { name, score: score === null ? null : clamp(Math.round(score)), status, evidence, limitations };
}

function weightedScore(factors) {
  const usable = factors.filter((item) => item.score !== null);
  if (!usable.length) return null;
  return Math.round(usable.reduce((sum, item) => sum + item.score, 0) / usable.length);
}

function reviewThemes(data) {
  return data.themes.map((item) => typeof item === 'string' ? item : item?.theme).filter(Boolean);
}

function createCustomerSegments(lead, data) {
  const category = clean(lead.businessCategory || data.profile.identity?.category) || 'this business category';
  const themes = reviewThemes(data);
  const reviewText = data.reviews.map((item) => item?.text || '').join(' ').toLowerCase();
  const services = Array.isArray(data.profile.services) ? data.profile.services : Array.isArray(lead.businessData?.services) ? lead.businessData.services : [];
  const signals = [...themes, ...services].map(String);
  const segments = [
    { id: 'quality_seekers', name: 'Quality-focused customers', rationale: 'Likely to compare reliability, service quality and outcomes.', signals: signals.filter((s) => /quality|professional|result|reliable|expert|product/i.test(s)).slice(0, 4) },
    { id: 'convenience_seekers', name: 'Convenience-driven customers', rationale: 'Likely to value location, speed, availability and ease of service.', signals: signals.filter((s) => /fast|quick|location|wait|convenient|delivery|available/i.test(s)).slice(0, 4) },
    { id: 'value_seekers', name: 'Value-conscious customers', rationale: 'Likely to compare price, value and perceived fairness.', signals: signals.filter((s) => /price|cost|expensive|cheap|value|afford/i.test(s)).slice(0, 4) },
    { id: 'experience_seekers', name: 'Experience-led customers', rationale: 'Likely to respond to service, atmosphere and the overall experience.', signals: signals.filter((s) => /staff|service|friendly|experience|ambience|atmosphere/i.test(s)).slice(0, 4) },
  ];
  const inferred = segments.filter((segment) => segment.signals.length > 0);
  const aiAudience = clean(data.brand?.audience?.primary?.segment);
  if (aiAudience && !inferred.some((segment) => segment.name.toLowerCase() === aiAudience.toLowerCase())) {
    inferred.push({ id: 'brand_dna_audience', name: aiAudience, rationale: 'Primary audience hypothesis from the existing AI-generated Brand DNA assessment.', signals: (data.brand?.customerIntent || []).map((item) => item?.intent).filter(Boolean).slice(0, 3), classification: 'ai_inferred' });
  }
  const fallback = {
    id: 'category_interest',
    name: 'Category-intent customers',
    rationale: `People actively seeking ${category.toLowerCase()} services; specific motivations are not yet evidenced.`,
    signals: [],
  };
  if (!inferred.length && /price|quality|convenience|experience/.test(reviewText)) inferred.push(fallback);
  if (!inferred.length) inferred.push(fallback);
  return inferred.map((segment) => ({
    ...segment,
    classification: segment.classification || 'inferred',
    confidence: segment.signals.length >= 2 ? 'medium' : 'low',
    evidenceCount: segment.signals.length,
    limitations: ['Segments are hypotheses inferred from public review themes and listed services, not verified customer demographics or transaction records.'],
  }));
}

function buildGrowthOpportunities(lead, data, factors) {
  const opportunities = [];
  if (!data.website && data.websiteKnownMissing) opportunities.push({
    title: 'Establish a measurable digital conversion channel',
    rationale: 'No website was found in the saved profile. A conversion-focused website may improve discovery and make enquiries measurable.',
    impact: 'potentially_high', effort: 'medium', horizon: '30-90 days',
    evidence: ['Website field is absent from the saved business profile.'],
    confidence: 'medium', classification: 'observed_gap',
  });
  if (!data.website && !data.websiteKnownMissing) opportunities.push({
    title: 'Verify the business website and digital footprint',
    rationale: 'The saved profile has no website URL, but no source has confirmed that the business lacks a website. Verify the website before treating this as a digital-presence gap.',
    impact: 'foundational', effort: 'low', horizon: '0-30 days',
    evidence: ['Website URL is absent; website absence has not been verified.'],
    confidence: 'low', classification: 'data_gap',
  });
  const digitalScore = asNumber(data.audit.overallScore);
  if (digitalScore !== null && digitalScore < 7) opportunities.push({
    title: 'Address digital experience weaknesses',
    rationale: `The saved digital audit score is ${digitalScore}/10. Prioritize the lowest-scoring audit categories.`,
    impact: 'medium', effort: 'medium', horizon: '30-60 days',
    evidence: [`Digital audit overall score: ${digitalScore}/10.`],
    confidence: 'medium', classification: 'measured_audit',
  });
  if (data.rating !== null && data.rating >= 4.2 && data.reviewCount !== null && data.reviewCount >= 20) opportunities.push({
    title: 'Build on existing reputation strength',
    rationale: 'The observed rating and review volume indicate a meaningful public reputation asset that can be incorporated into conversion journeys.',
    impact: 'medium', effort: 'low', horizon: '0-30 days',
    evidence: [`Observed rating: ${data.rating}/5.`, `Observed review count: ${data.reviewCount}.`],
    confidence: 'medium', classification: 'observed_signal',
  });
  if (data.negative !== null && data.negative > data.positive) opportunities.push({
    title: 'Resolve recurring customer friction',
    rationale: 'Negative sentiment exceeds positive sentiment in the available review analysis. Investigate recurring themes before investing in acquisition.',
    impact: 'high', effort: 'medium', horizon: '0-30 days',
    evidence: [`Sentiment counts: ${data.positive} positive, ${data.neutral ?? 0} neutral, ${data.negative} negative.`],
    confidence: 'medium', classification: 'observed_signal',
  });
  if (opportunities.length === 0) opportunities.push({
    title: 'Improve measurement before committing growth spend',
    rationale: 'The saved profile does not yet contain enough evidence to identify a high-confidence growth lever. Add website, customer, financial or historical performance data.',
    impact: 'foundational', effort: 'low', horizon: '0-30 days',
    evidence: ['Insufficient verified performance inputs for a specific growth recommendation.'],
    confidence: 'low', classification: 'data_gap',
  });
  return opportunities;
}

function buildRiskSignals(data) {
  const risks = [];
  if (data.rating !== null && data.rating < 3.5) risks.push({ severity: 'high', title: 'Low observed public rating', evidence: [`Observed rating: ${data.rating}/5.`], classification: 'observed_signal' });
  if (data.negative !== null && data.positive !== null && data.negative > data.positive) risks.push({ severity: 'high', title: 'Negative review sentiment outweighs positive sentiment', evidence: [`Positive: ${data.positive}; negative: ${data.negative}.`], classification: 'observed_signal' });
  if (!data.website) risks.push({ severity: 'medium', title: 'No website recorded', evidence: ['Website field is absent from the saved profile.'], classification: 'data_gap' });
  if (data.reviewCount !== null && data.reviewCount < 5) risks.push({ severity: 'low', title: 'Limited public review sample', evidence: [`Only ${data.reviewCount} reviews are recorded in the saved profile.`], classification: 'coverage_limit' });
  if (!data.rating && !data.reviewCount) risks.push({ severity: 'unknown', title: 'Reputation trend cannot be assessed', evidence: ['No usable rating or review count was found.'], classification: 'unknown' });
  return risks;
}

export function buildBusinessAudit(lead, options = {}) {
  if (!lead || typeof lead !== 'object' || !lead._id) throw new Error('A saved business record is required');
  const data = dataFor(lead);
  const auditScore = asNumber(data.audit.overallScore);
  const digital = auditScore === null ? null : clamp(auditScore * 10);
  const reputation = data.rating === null ? null : clamp((data.rating / 5) * 100);
  const profileCompleteness = (() => {
    const fields = [clean(lead.businessName), clean(lead.businessCategory), clean(lead.location?.address || lead.location?.city), clean(lead.contact?.phone), data.website, data.rating !== null ? 'rating' : null, data.reviewCount !== null ? 'reviews' : null];
    return Math.round(fields.filter(Boolean).length / fields.length * 100);
  })();
  const customerEvidence = data.reviews.length || data.themes.length;
  const factors = [
    factor('Digital maturity', digital, digital === null ? 'not_assessed' : 'assessed', digital === null ? [] : [`Digital audit: ${auditScore}/10.`], digital === null ? ['No completed digital audit score is available.'] : []),
    factor('Public reputation', reputation, reputation === null ? 'not_assessed' : 'assessed', reputation === null ? [] : [`Public rating: ${data.rating}/5.`, ...(data.reviewCount !== null ? [`Review count: ${data.reviewCount}.`] : [])], reputation === null ? ['No usable public rating is available.'] : []),
    factor('Profile completeness', profileCompleteness, 'assessed', [`Known profile fields: ${profileCompleteness}%.`]),
    factor('Customer insight coverage', customerEvidence ? clamp(35 + customerEvidence * 4, 35, 95) : null, customerEvidence ? 'partial' : 'not_assessed', customerEvidence ? [`${data.reviews.length} saved reviews and ${data.themes.length} review themes.`] : [], customerEvidence ? ['Review samples may not represent the full customer base.'] : ['No review text or themes are available.']),
  ];
  const healthScore = weightedScore(factors);
  const riskSignals = buildRiskSignals(data);
  const weightedRisk = riskSignals.reduce((sum, risk) => sum + (risk.severity === 'high' ? 28 : risk.severity === 'medium' ? 16 : risk.severity === 'low' ? 7 : 0), 0);
  const declineRiskScore = clamp(weightedRisk);
  const opportunitySignals = buildGrowthOpportunities(lead, data, factors);
  const serviceList = Array.isArray(data.profile.services) ? data.profile.services : Array.isArray(lead.businessData?.services) ? lead.businessData.services : [];
  const identifiedOpportunities = opportunitySignals.filter((item) => item.classification !== 'data_gap');
  const growthScoreFactors = [
    { name: 'Identified improvement levers', score: identifiedOpportunities.length ? Math.min(40, identifiedOpportunities.length * 15) : null, maximum: 40, observed: identifiedOpportunities.length > 0, evidence: identifiedOpportunities.length ? identifiedOpportunities.map((item) => item.title) : ['No independently evidenced improvement lever is available yet.'] },
    { name: 'Reputation strength', score: data.rating !== null ? (data.rating >= 4.2 ? 20 : 0) : null, maximum: 20, observed: data.rating !== null, evidence: data.rating !== null ? [`Observed rating: ${data.rating}/5.`] : ['Public rating is unknown.'] },
    { name: 'Review evidence depth', score: data.reviewCount !== null ? (data.reviewCount >= 50 ? 15 : data.reviewCount >= 20 ? 10 : 0) : null, maximum: 15, observed: data.reviewCount !== null, evidence: data.reviewCount !== null ? [`Observed review count: ${data.reviewCount}.`] : ['Review count is unknown.'] },
    { name: 'Service information coverage', score: serviceList.length ? (serviceList.length >= 3 ? 10 : 5) : null, maximum: 10, observed: serviceList.length > 0, evidence: serviceList.length ? [`${serviceList.length} services recorded.`] : ['Service information is unavailable.'] },
    { name: 'Digital channel foundation', score: data.website ? 15 : data.websiteKnownMissing ? 5 : null, maximum: 15, observed: Boolean(data.website || data.websiteKnownMissing), evidence: [data.website ? 'Website URL recorded in the saved profile.' : data.websiteKnownMissing ? 'A source explicitly confirmed that no website was found.' : 'Website status is unknown; no penalty is applied for missing data.'] },
  ];
  const growthPotentialScore = clamp(growthScoreFactors.reduce((sum, item) => sum + (item.score ?? 0), 0));
  const growthEvidenceCoverage = Math.round((growthScoreFactors.filter((item) => item.observed === true).reduce((sum, item) => sum + item.maximum, 0) / 100) * 100);
  const evidenceCount = data.facts.length + data.reviews.length + data.themes.length + factors.reduce((sum, item) => sum + item.evidence.length, 0);
  const confidence = evidenceCount >= 12 && profileCompleteness >= 70 ? 'medium' : 'low';
  const limitations = [
    'Growth potential is an opportunity-priority indicator, not a forecast of revenue or guaranteed growth.',
    'Decline risk reflects current observed warning signals; it does not establish that the business is declining.',
    'Customer segments are inferred from public signals and are not verified demographics.',
    'Financial performance, market share and total addressable demand are not inferred without supporting inputs.',
    ...(data.unknowns.length ? [`${data.unknowns.length} unresolved business data fields remain.`] : []),
  ];
  return {
    auditId: `${lead._id}-audit-${new Date().toISOString().replace(/[:.]/g, '-')}`,
    businessId: lead._id,
    businessName: lead.businessName || data.profile.identity?.name || 'Unnamed business',
    category: lead.businessCategory || data.profile.identity?.category || null,
    location: lead.location || null,
    generatedAt: new Date().toISOString(),
    overall: {
      healthScore,
      growthPotentialScore,
      growthEvidenceCoverage,
      declineRiskScore,
      profileCompleteness,
      confidence,
      classification: 'evidence_based_assessment',
    },
    dimensions: factors,
    brandIntelligence: {
      status: data.brand?.positioning?.statement ? 'AVAILABLE' : 'NOT_AVAILABLE',
      classification: 'ai_inferred',
      positioning: data.brand?.positioning?.statement || null,
      differentiation: data.brand?.positioning?.differentiation || null,
      marketPosition: data.brand?.positioning?.marketPosition || null,
      pricePosition: data.brand?.positioning?.pricePosition || null,
      primaryAudience: data.brand?.audience?.primary?.segment || null,
      audienceConfidence: asNumber(data.brand?.audience?.primary?.confidence),
      painPoints: Array.isArray(data.brand?.painPoints) ? data.brand.painPoints.slice(0, 8) : [],
      purchaseTriggers: Array.isArray(data.brand?.purchaseTriggers) ? data.brand.purchaseTriggers.slice(0, 8) : [],
      strategicRecommendations: Array.isArray(data.brand?.strategicRecommendations) ? data.brand.strategicRecommendations.slice(0, 8) : [],
      limitations: ['Brand DNA is AI-generated strategic interpretation. Validate audience, differentiation and positioning with first-party customer research.'],
    },
    customerIntelligence: {
      segments: createCustomerSegments(lead, data),
      sentiment: { positive: data.positive, neutral: data.neutral, negative: data.negative, sampleSize: data.reviews.length },
      themes: reviewThemes(data),
      classification: 'inferred_from_public_signals',
    },
    growthIntelligence: {
      score: growthPotentialScore,
      scoreFactors: growthScoreFactors,
      scoringMethod: 'Sum of five capped observable-signal components: identified improvement levers (40), reputation strength (20), review evidence depth (15), service information coverage (10), and digital channel foundation (15). Unknown inputs are not treated as confirmed negative signals; growthEvidenceCoverage reports the share of component weight supported by observations. This is an opportunity-readiness index, not a probability or forecast.',
      evidenceCoveragePercent: growthEvidenceCoverage,
      status: growthEvidenceCoverage >= 70 ? 'EVIDENCE_SUPPORTED' : 'PARTIAL_EVIDENCE',
      opportunities: opportunitySignals,
      forecastStatus: 'INSUFFICIENT_HISTORICAL_DATA',
      note: 'Use timestamped business observations to generate directional forecasts. This score is not a revenue forecast.',
    },
    riskIntelligence: { score: declineRiskScore, signals: riskSignals, status: riskSignals.some((item) => item.severity === 'high') ? 'ATTENTION_REQUIRED' : 'NO_HIGH_RISK_SIGNAL_OBSERVED' },
    competitorIntelligence: {
      status: 'WORKSPACE_BENCHMARK_ONLY',
      note: 'Competitor relationships require explicit verification. Category and location matches in the workspace are peer benchmarks, not confirmed competitors.',
    },
    financialIntelligence: {
      status: 'INPUT_REQUIRED',
      note: 'Revenue and profitability scenarios require user-supplied financial assumptions. They are never estimated from ratings or listing data.',
    },
    recommendations: opportunitySignals,
    evidence: {
      facts: data.facts.slice(0, 30),
      rating: data.rating,
      reviewCount: data.reviewCount,
      website: data.website,
      provenance: data.profile.provenance || {},
      sourceTrace: lead.source?.providerTrace || lead.source?.validation || null,
    },
    limitations,
    methodologyVersion: 'business-audit-v1',
    ...options,
  };
}

export function buildFinancialScenario(inputs = {}) {
  const required = ['monthlyTransactions', 'averageTransactionValue', 'grossMarginPercent', 'monthlyOperatingCosts'];
  const missing = required.filter((key) => inputs[key] === null || inputs[key] === undefined || inputs[key] === '' || !Number.isFinite(Number(inputs[key])) || Number(inputs[key]) < 0);
  if (missing.length) return { status: 'INPUT_REQUIRED', missing, note: 'Provide non-negative monthly transactions, average transaction value, gross margin percentage and monthly operating costs.' };
  const transactions = Number(inputs.monthlyTransactions);
  const averageValue = Number(inputs.averageTransactionValue);
  const margin = Number(inputs.grossMarginPercent);
  const costs = Number(inputs.monthlyOperatingCosts);
  if (margin > 100) throw new Error('grossMarginPercent must be between 0 and 100');
  const scenarios = [
    { name: 'Conservative', transactionChangePercent: -5, valueChangePercent: 0 },
    { name: 'Base case', transactionChangePercent: 0, valueChangePercent: 0 },
    { name: 'Optimistic', transactionChangePercent: 10, valueChangePercent: 3 },
  ].map((scenario) => {
    const projectedTransactions = transactions * (1 + scenario.transactionChangePercent / 100);
    const projectedRevenue = projectedTransactions * averageValue * (1 + scenario.valueChangePercent / 100);
    const grossProfit = projectedRevenue * margin / 100;
    return {
      ...scenario,
      monthlyTransactions: Number(projectedTransactions.toFixed(1)),
      monthlyRevenue: Number(projectedRevenue.toFixed(2)),
      estimatedGrossProfit: Number(grossProfit.toFixed(2)),
      estimatedOperatingSurplus: Number((grossProfit - costs).toFixed(2)),
      assumptions: ['Scenario changes are illustrative sensitivities, not market forecasts.', 'Operating costs are held constant.', 'Average transaction value and gross margin are user-supplied.'],
    };
  });
  return { status: 'SCENARIO_READY', currency: clean(inputs.currency) || 'INR', generatedAt: new Date().toISOString(), inputs: { monthlyTransactions: transactions, averageTransactionValue: averageValue, grossMarginPercent: margin, monthlyOperatingCosts: costs }, scenarios, breakEvenRevenue: margin > 0 ? Number((costs / (margin / 100)).toFixed(2)) : null, disclaimer: 'Illustrative financial model based solely on user-provided inputs. Not audited financial data or investment advice.' };
}
