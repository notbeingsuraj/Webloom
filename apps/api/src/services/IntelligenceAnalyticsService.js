const MIN_FORECAST_POINTS = 3;

function finiteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function linearRegression(points) {
  const valid = points.filter((point) => finiteNumber(point.x) && finiteNumber(point.y));
  if (valid.length < MIN_FORECAST_POINTS) return null;
  const meanX = valid.reduce((sum, point) => sum + point.x, 0) / valid.length;
  const meanY = valid.reduce((sum, point) => sum + point.y, 0) / valid.length;
  const denominator = valid.reduce((sum, point) => sum + ((point.x - meanX) ** 2), 0);
  if (denominator === 0) return null;
  const slope = valid.reduce((sum, point) => sum + ((point.x - meanX) * (point.y - meanY)), 0) / denominator;
  const intercept = meanY - slope * meanX;
  const residuals = valid.map((point) => point.y - (intercept + slope * point.x));
  const residualStdDev = Math.sqrt(residuals.reduce((sum, value) => sum + value ** 2, 0) / Math.max(1, valid.length - 2));
  return { slope, intercept, residualStdDev, observations: valid.length, predict: (x) => intercept + slope * x };
}

function groupBy(items, selector) {
  return items.reduce((groups, item) => {
    const key = selector(item) || 'Unknown';
    (groups[key] ||= []).push(item);
    return groups;
  }, {});
}

function businessName(lead) {
  return lead.businessName || lead.analysis?.businessData?.identity?.name || 'Unknown business';
}

function businessCategory(lead) {
  return lead.businessCategory || lead.analysis?.businessData?.identity?.category || 'Uncategorized';
}

function businessLocation(lead) {
  return lead.location?.city || lead.location?.address || 'Unknown location';
}

function rating(lead) {
  const value = lead.businessData?.rating ?? lead.analysis?.businessData?.rating;
  return finiteNumber(value) ? value : null;
}

function reviewCount(lead) {
  const value = lead.businessData?.reviewCount ?? lead.analysis?.businessData?.reviewCount;
  return finiteNumber(value) ? value : null;
}

export function buildOverview(leads = []) {
  const categories = groupBy(leads, businessCategory);
  const locations = groupBy(leads, businessLocation);
  const ratings = leads.map(rating).filter(finiteNumber);
  const reviewCounts = leads.map(reviewCount).filter(finiteNumber);
  const opportunities = leads.filter((lead) => finiteNumber(lead.opportunityScore?.total));
  return {
    generatedAt: new Date().toISOString(),
    totals: {
      businesses: leads.length,
      categories: Object.keys(categories).length,
      locations: Object.keys(locations).length,
      opportunities: opportunities.length,
    },
    quality: {
      businessesWithRating: ratings.length,
      averageRating: ratings.length ? Number((ratings.reduce((sum, value) => sum + value, 0) / ratings.length).toFixed(2)) : null,
      businessesWithReviewCount: reviewCounts.length,
      totalObservedReviews: reviewCounts.reduce((sum, value) => sum + value, 0),
    },
    topCategories: Object.entries(categories).map(([name, items]) => ({ name, businesses: items.length }))
      .sort((a, b) => b.businesses - a.businesses).slice(0, 8),
    topLocations: Object.entries(locations).map(([name, items]) => ({ name, businesses: items.length }))
      .sort((a, b) => b.businesses - a.businesses).slice(0, 8),
    recentBusinesses: [...leads].sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
      .slice(0, 8).map((lead) => ({ id: lead._id, name: businessName(lead), category: businessCategory(lead), location: businessLocation(lead), rating: rating(lead), reviewCount: reviewCount(lead), createdAt: lead.createdAt })),
    dataNotice: 'Metrics describe businesses saved in this local Webloom workspace. They are not estimates of total market size or demand.',
  };
}

export function buildMarketAnalysis(leads = [], filters = {}) {
  const filtered = leads.filter((lead) => {
    const category = businessCategory(lead).toLowerCase();
    const location = businessLocation(lead).toLowerCase();
    return (!filters.category || category.includes(String(filters.category).toLowerCase()))
      && (!filters.location || location.includes(String(filters.location).toLowerCase()));
  });
  const ratings = filtered.map(rating).filter(finiteNumber);
  const groups = groupBy(filtered, businessCategory);
  return {
    generatedAt: new Date().toISOString(),
    scope: { category: filters.category || null, location: filters.location || null, savedBusinesses: filtered.length },
    observedBusinessCount: filtered.length,
    averageRating: ratings.length ? Number((ratings.reduce((sum, value) => sum + value, 0) / ratings.length).toFixed(2)) : null,
    categories: Object.entries(groups).map(([name, items]) => ({
      name, observedBusinesses: items.length,
      averageRating: (() => { const values = items.map(rating).filter(finiteNumber); return values.length ? Number((values.reduce((a, b) => a + b, 0) / values.length).toFixed(2)) : null; })(),
      observedReviewCount: items.map(reviewCount).filter(finiteNumber).reduce((sum, value) => sum + value, 0),
    })).sort((a, b) => b.observedBusinesses - a.observedBusinesses),
    limitations: ['This analysis covers only businesses saved in Webloom.', 'Listing counts are not market size, revenue, demand, or market share.', 'A trend requires repeated historical snapshots; a one-time scan is only a baseline.'],
  };
}

export function detectTrends(snapshots = []) {
  const dated = snapshots.filter((snapshot) => snapshot && snapshot.capturedAt && snapshot.businesses);
  if (dated.length < 2) {
    return { status: 'INSUFFICIENT_HISTORICAL_DATA', requiredSnapshots: 2, availableSnapshots: dated.length, signals: [] };
  }
  const ordered = [...dated].sort((a, b) => new Date(a.capturedAt) - new Date(b.capturedAt));
  const previous = ordered[ordered.length - 2];
  const latest = ordered[ordered.length - 1];
  const previousCounts = previous.businesses || {};
  const latestCounts = latest.businesses || {};
  const categories = new Set([...Object.keys(previousCounts), ...Object.keys(latestCounts)]);
  const signals = [];
  for (const category of categories) {
    const before = Number(previousCounts[category] || 0);
    const after = Number(latestCounts[category] || 0);
    if (before === 0 && after > 0) {
      signals.push({ type: 'NEW_CATEGORY_OBSERVED', category, previousCount: 0, currentCount: after, change: null, confidence: 'low', evidence: [previous.capturedAt, latest.capturedAt] });
    } else if (before > 0 && after !== before) {
      const change = Number((((after - before) / before) * 100).toFixed(1));
      signals.push({ type: change > 0 ? 'OBSERVED_GROWTH' : 'OBSERVED_DECLINE', category, previousCount: before, currentCount: after, changePercent: change, confidence: 'low', evidence: [previous.capturedAt, latest.capturedAt] });
    }
  }
  return { status: 'OK', comparedSnapshots: 2, from: previous.capturedAt, to: latest.capturedAt, signals, note: 'Signals compare saved Webloom scans only; changes may reflect collection coverage rather than true market movement.' };
}

export function forecastReviewGrowth(observations = [], horizonDays = 30) {
  const points = observations.filter((item) => item?.reviewCount !== null && item?.reviewCount !== undefined)
    .map((item, index) => ({ x: index, y: Number(item.reviewCount) }))
    .filter((point) => finiteNumber(point.y) && point.y >= 0);
  if (points.length < MIN_FORECAST_POINTS) {
    return { status: 'INSUFFICIENT_HISTORICAL_DATA', requiredObservations: MIN_FORECAST_POINTS, availableObservations: points.length, forecast: null };
  }
  const model = linearRegression(points);
  if (!model) return { status: 'INSUFFICIENT_VARIATION', forecast: null };
  const forecast = Math.max(0, model.predict(points.length - 1 + Math.max(1, horizonDays / 30)));
  return {
    status: 'OK',
    model: 'ordinary_least_squares_linear_regression',
    horizonDays: Math.max(1, Math.min(365, Number(horizonDays) || 30)),
    historicalObservations: points.length,
    latestObservedReviewCount: points[points.length - 1].y,
    forecastReviewCount: Number(forecast.toFixed(1)),
    residualStandardDeviation: Number(model.residualStdDev.toFixed(2)),
    confidenceInterval: null,
    limitations: ['This is a simple directional extrapolation, not a causal forecast.', 'Observation spacing is treated as regular; irregular collection intervals reduce accuracy.', 'No confidence interval is claimed because the dataset is typically too small for reliable interval calibration.'],
  };
}

export function scoreOpportunity(lead = {}) {
  // Missing is not the same as false. Only score a missing website when an
  // upstream source explicitly recorded that no website was found.
  const auditRaw = lead.analysis?.audit?.overallScore;
  const auditScore = auditRaw !== null && auditRaw !== undefined && auditRaw !== '' ? Number(auditRaw) : null;
  const validAuditScore = finiteNumber(auditScore) && auditScore >= 0 && auditScore <= 10 ? auditScore : null;
  const ratingValue = rating(lead);
  const reviewValue = reviewCount(lead);
  const website = lead.contact?.website || lead.analysis?.businessData?.contact?.website || lead.analysis?.businessData?.identity?.website || null;
  const explicitNoWebsite = lead.websiteExists === false
    || lead.businessData?.websiteExists === false
    || lead.analysis?.businessData?.websiteExists === false
    || lead.analysis?.digitalPresence?.websiteStatus === 'not_found';
  const hasContact = Boolean(lead.contact?.phone || lead.contact?.email
    || lead.analysis?.businessData?.contact?.phone || lead.analysis?.businessData?.contact?.email);
  const factors = [];
  if (website) factors.push({ id: 'website_present', points: 0, maxPoints: 35, observed: true, evidence: 'A website URL is present in the saved business profile.' });
  else if (explicitNoWebsite) factors.push({ id: 'website_missing', points: 35, maxPoints: 35, observed: true, evidence: 'An upstream source explicitly recorded that no website was found.' });
  if (validAuditScore !== null) factors.push({
    id: 'digital_audit', points: Math.max(0, Math.min(30, 30 - validAuditScore * 3)),
    maxPoints: 30, observed: true, evidence: `Digital audit score: ${validAuditScore}/10.`
  });
  if (ratingValue !== null) factors.push({
    id: 'public_rating', points: ratingValue < 4 ? 15 : 0,
    maxPoints: 15, observed: true, evidence: `Observed public rating: ${ratingValue}/5.`
  });
  if (reviewValue !== null && ratingValue !== null) factors.push({
    id: 'review_volume_and_rating', points: reviewValue >= 20 && ratingValue < 4.2 ? 10 : 0,
    maxPoints: 10, observed: true, evidence: `Observed review count: ${reviewValue}; rating: ${ratingValue}/5.`
  });
  if (hasContact || lead.contact?.phone === null || lead.contact?.email === null) factors.push({
    id: 'contactability', points: hasContact ? 0 : 10,
    maxPoints: 10, observed: true, evidence: hasContact ? 'At least one direct contact detail is present.' : 'Contact fields are explicitly empty in the saved profile.'
  });
  const evidence = factors.map((item) => item.evidence);
  const score = factors.length ? Math.round(factors.reduce((sum, item) => sum + item.points, 0)) : 0;
  const coverage = Math.round((factors.reduce((sum, item) => sum + item.maxPoints, 0) / 100) * 100);
  const confidence = factors.length >= 4 ? 'medium' : factors.length >= 2 ? 'low' : 'very_low';
  return {
    score,
    status: factors.length ? 'PARTIAL_EVIDENCE' : 'INSUFFICIENT_DATA',
    priority: !factors.length ? 'unrated' : score >= 65 ? 'high' : score >= 35 ? 'medium' : 'low',
    evidence,
    factors,
    methodology: { version: 'opportunity-score-v2', observedFactorCount: factors.length, evidenceCoveragePercent: coverage, confidence },
    confidence,
    disclaimer: 'This is an evidence-limited audit prioritization heuristic, not a prediction of revenue, growth, demand or commercial intent. Missing data is not treated as a negative business signal.'
  };
}

export function buildSentimentOverview(leads = []) {
  const counts = { positive: 0, neutral: 0, negative: 0 };
  const themes = {};
  let reviewsAnalysed = 0;
  let businessesWithReviews = 0;
  for (const lead of leads) {
    const reputation = lead.businessData?.reputation || lead.analysis?.businessData?.reputation || {};
    const reviews = Array.isArray(reputation.reviews) ? reputation.reviews : Array.isArray(lead.businessData?.reviews) ? lead.businessData.reviews : [];
    if (reviews.length) businessesWithReviews += 1;
    for (const review of reviews) {
      const score = Number(review?.rating);
      if (!Number.isFinite(score)) continue;
      reviewsAnalysed += 1;
      if (score >= 4) counts.positive += 1;
      else if (score <= 2) counts.negative += 1;
      else counts.neutral += 1;
    }
    const items = Array.isArray(reputation.themes) ? reputation.themes : [];
    for (const item of items) {
      const name = typeof item === 'string' ? item : item?.theme;
      if (typeof name === 'string' && name.trim()) themes[name.trim()] = (themes[name.trim()] || 0) + (Number(item?.reviewCount) || 1);
    }
  }
  return {
    reviewsAnalysed, businessesWithReviews, distribution: counts,
    topThemes: Object.entries(themes).map(([theme, observations]) => ({ theme, observations })).sort((a, b) => b.observations - a.observations).slice(0, 10),
    status: reviewsAnalysed ? 'OK' : 'NO_RATED_REVIEWS_AVAILABLE',
    methodology: 'Review-level sentiment is derived only from saved star ratings: 4–5 positive, 3 neutral, 1–2 negative. Text sentiment is not inferred by this metric.'
  };
}

function normalizedPeerKey(value) {
  return String(value || '').trim().toLocaleLowerCase().replace(/\\s+/g, ' ');
}
function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return Number((sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2).toFixed(2));
}
function percentileRank(values, targetValue) {
  if (targetValue == null || !values.length) return null;
  return Math.round((values.filter((value) => value <= targetValue).length / values.length) * 100);
}
export function buildCompetitorComparisons(leads = [], businessId = null) {
  const target = businessId ? leads.find((lead) => lead._id === businessId) : null;
  const category = target ? businessCategory(target) : null;
  const location = target ? businessLocation(target) : null;
  const categoryKey = normalizedPeerKey(category);
  const locationKey = normalizedPeerKey(location);
  const peers = leads.filter((lead) => {
    if (target && lead._id === target._id) return false;
    return (!target || (
      normalizedPeerKey(businessCategory(lead)) === categoryKey
      && normalizedPeerKey(businessLocation(lead)) === locationKey
    ));
  });
  const ratings = peers.map(rating).filter(finiteNumber);
  const reviews = peers.map(reviewCount).filter((value) => finiteNumber(value) && value >= 0);
  const targetRating = target ? rating(target) : null;
  const targetReviews = target ? reviewCount(target) : null;
  const sufficientPeers = peers.length >= 3;
  return {
    status: !target ? (peers.length ? 'WORKSPACE_COHORT' : 'NO_DATA')
      : sufficientPeers ? 'COMPARABLE_COHORT_AVAILABLE' : 'INSUFFICIENT_PEERS',
    target: target ? { id: target._id, name: businessName(target), category, location, rating: targetRating, reviewCount: targetReviews } : null,
    peerCount: peers.length,
    cohortQuality: { minimumRecommendedPeers: 3, sufficientForDirectionalComparison: sufficientPeers, ratingSampleSize: ratings.length, reviewCountSampleSize: reviews.length },
    peerAverageRating: ratings.length ? Number((ratings.reduce((sum, value) => sum + value, 0) / ratings.length).toFixed(2)) : null,
    peerMedianRating: median(ratings),
    peerAverageReviewCount: reviews.length ? Number((reviews.reduce((sum, value) => sum + value, 0) / reviews.length).toFixed(1)) : null,
    peerMedianReviewCount: median(reviews),
    targetPercentile: {
      rating: targetRating === null ? null : percentileRank(ratings, targetRating),
      reviewCount: targetReviews === null ? null : percentileRank(reviews, targetReviews),
      note: 'Percentiles compare the target against saved peer observations only; they are not market-wide rankings.'
    },
    peers: peers.map((lead) => ({ id: lead._id, name: businessName(lead), category: businessCategory(lead), location: businessLocation(lead), rating: rating(lead), reviewCount: reviewCount(lead) })),
    limitations: [
      'Comparisons use only businesses saved in this Webloom workspace.',
      target ? 'The peer group is a normalized category and location match, not a verified competitor relationship.' : 'Without a target business, this is a workspace cohort, not a competitor group.',
      'Fewer than three peers is insufficient for a stable directional benchmark.',
      'Missing ratings and review counts are excluded from their respective samples, not treated as zero.'
    ]
  };
}

export default { buildOverview, buildMarketAnalysis, detectTrends, forecastReviewGrowth, scoreOpportunity, buildSentimentOverview, buildCompetitorComparisons };
