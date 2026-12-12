import express from 'express';
import { leadCache } from './leads.js';
import { localStore } from '../storage/LocalFileStore.js';
import {
  buildOverview, buildMarketAnalysis, detectTrends, forecastReviewGrowth, scoreOpportunity, buildSentimentOverview, buildCompetitorComparisons
} from '../services/IntelligenceAnalyticsService.js';
import { buildBusinessAudit, buildFinancialScenario } from '../services/BusinessAuditService.js';

const router = express.Router();
function currentLeads() { return Array.from(leadCache.values()); }
function findBusiness(id) { return leadCache.get(id) || null; }

function buildMarketSnapshot(leads) {
  const businesses = {};
  const locations = {};
  for (const lead of leads) {
    const category = lead.businessCategory || lead.analysis?.businessData?.identity?.category || 'Uncategorized';
    const location = lead.location?.city || lead.location?.address || 'Unknown location';
    businesses[category] = (businesses[category] || 0) + 1;
    locations[location] = (locations[location] || 0) + 1;
  }
  return { capturedAt: new Date().toISOString(), totalBusinesses: leads.length, businesses, locations };
}

router.get('/overview', (req, res) => res.json({ success: true, data: buildOverview(currentLeads()) }));
router.get('/markets', (req, res) => res.json({ success: true, data: buildMarketAnalysis(currentLeads(), { category: req.query.category, location: req.query.location }) }));

router.post('/markets/snapshot', async (req, res, next) => {
  try {
    await localStore.initialize();
    const snapshot = buildMarketSnapshot(currentLeads());
    const filename = snapshot.capturedAt.replace(/[:.]/g, '-') + '.json';
    await localStore.writeJSON(`markets/snapshots/${filename}`, snapshot);
    res.status(201).json({ success: true, data: snapshot });
  } catch (error) { next(error); }
});

router.get('/trends', async (req, res, next) => {
  try {
    await localStore.initialize();
    res.json({ success: true, data: detectTrends(await localStore.listJSON('markets/snapshots')) });
  } catch (error) { next(error); }
});
router.get('/sentiment', (req, res) => res.json({ success: true, data: buildSentimentOverview(currentLeads()) }));
router.get('/competitors', (req, res) => res.json({ success: true, data: buildCompetitorComparisons(currentLeads(), req.query.businessId || null) }));
router.get('/opportunities', (req, res) => {
  const opportunities = currentLeads().map((lead) => ({ id: lead._id, businessName: lead.businessName, category: lead.businessCategory, location: lead.location, ...scoreOpportunity(lead) })).sort((a, b) => b.score - a.score);
  res.json({ success: true, data: opportunities });
});

/** Full evidence-led audit for one saved business. */
router.get('/audits/:businessId', (req, res) => {
  const lead = findBusiness(req.params.businessId);
  if (!lead) return res.status(404).json({ success: false, error: 'Business not found', code: 'BUSINESS_NOT_FOUND' });
  res.json({ success: true, data: buildBusinessAudit(lead) });
});

/** Portfolio audit index with the same scoring methodology used by detail audits. */
router.get('/audits', (req, res) => {
  const audits = currentLeads().map((lead) => buildBusinessAudit(lead));
  const average = (key) => {
    const values = audits.map((item) => item.overall[key]).filter((value) => Number.isFinite(value));
    return values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : null;
  };
  res.json({ success: true, data: {
    generatedAt: new Date().toISOString(),
    totals: { businesses: audits.length, highRisk: audits.filter((item) => item.riskIntelligence.score >= 50).length, highGrowthPotential: audits.filter((item) => item.growthIntelligence.score >= 60).length },
    averages: { health: average('healthScore'), growthPotential: average('growthPotentialScore'), declineRisk: average('declineRiskScore') },
    audits: audits.sort((a, b) => (b.overall.growthPotentialScore || 0) - (a.overall.growthPotentialScore || 0))
  } });
});

/** Save a reproducible audit snapshot to local files. */
router.post('/audits/:businessId/generate', async (req, res, next) => {
  try {
    const lead = findBusiness(req.params.businessId);
    if (!lead) return res.status(404).json({ success: false, error: 'Business not found', code: 'BUSINESS_NOT_FOUND' });
    await localStore.initialize();
    const audit = buildBusinessAudit(lead);
    await localStore.writeJSON(`businesses/${lead._id}/audits/${audit.auditId}.json`, audit);
    res.status(201).json({ success: true, data: audit });
  } catch (error) { next(error); }
});

/** Financial scenario calculator accepts explicit user-supplied inputs only. */
router.post('/audits/:businessId/financial-scenario', async (req, res, next) => {
  try {
    const lead = findBusiness(req.params.businessId);
    if (!lead) return res.status(404).json({ success: false, error: 'Business not found', code: 'BUSINESS_NOT_FOUND' });
    const scenario = buildFinancialScenario(req.body || {});
    if (scenario.status === 'INPUT_REQUIRED') return res.status(422).json({ success: false, data: scenario });
    await localStore.initialize();
    const record = { businessId: lead._id, businessName: lead.businessName, ...scenario };
    const filename = `${Date.now()}-financial-scenario.json`;
    await localStore.writeJSON(`businesses/${lead._id}/financial-scenarios/${filename}`, record);
    res.status(201).json({ success: true, data: record });
  } catch (error) { next(error); }
});


/** Historical reputation trajectory. Review velocity is a public-signal proxy, not revenue growth. */
router.get('/predictions/:businessId/trajectory', async (req, res, next) => {
  try {
    await localStore.initialize();
    const observations = (await localStore.listJSON(`businesses/${req.params.businessId}/history`))
      .filter((item) => item?.capturedAt)
      .sort((a, b) => new Date(a.capturedAt) - new Date(b.capturedAt));
    const usable = observations.filter((item) => Number.isFinite(Number(item.reviewCount)) && item.reviewCount !== null);
    if (usable.length < 3) return res.json({ success: true, data: {
      status: 'INSUFFICIENT_HISTORICAL_DATA', requiredObservations: 3, availableObservations: usable.length,
      note: 'Collect at least three timestamped review-count observations before interpreting direction.'
    } });
    const firstAt = new Date(usable[0].capturedAt).getTime();
    const points = usable.map((item) => ({ day: (new Date(item.capturedAt).getTime() - firstAt) / 86400000, count: Number(item.reviewCount), rating: item.rating !== null && item.rating !== undefined && Number.isFinite(Number(item.rating)) ? Number(item.rating) : null }));
    const meanX = points.reduce((sum, item) => sum + item.day, 0) / points.length;
    const meanY = points.reduce((sum, item) => sum + item.count, 0) / points.length;
    const denominator = points.reduce((sum, item) => sum + (item.day - meanX) ** 2, 0);
    if (!denominator) return res.json({ success: true, data: { status: 'INSUFFICIENT_TIME_VARIATION', availableObservations: points.length, note: 'Observations need to be captured at different times.' } });
    const slope = points.reduce((sum, item) => sum + (item.day - meanX) * (item.count - meanY), 0) / denominator;
    const intercept = meanY - slope * meanX;
    const latest = points[points.length - 1];
    const forecast = (days) => Math.max(0, Number((intercept + slope * (latest.day + days)).toFixed(1)));
    const latestRating = [...points].reverse().find((item) => item.rating !== null)?.rating ?? null;
    const firstRating = points.find((item) => item.rating !== null)?.rating ?? null;
    const direction = slope > 0.02 ? 'POSITIVE_REVIEW_MOMENTUM' : slope < -0.02 ? 'NEGATIVE_REVIEW_MOMENTUM' : 'FLAT_REVIEW_MOMENTUM';
    res.json({ success: true, data: {
      status: 'OK', direction, observations: points.length, capturedFrom: usable[0].capturedAt, capturedTo: usable[usable.length - 1].capturedAt,
      averageDailyReviewChange: Number(slope.toFixed(3)), latestObservedReviewCount: latest.count,
      projectedReviewCount30Days: forecast(30), projectedReviewCount90Days: forecast(90),
      ratingChange: firstRating !== null && latestRating !== null ? Number((latestRating - firstRating).toFixed(2)) : null,
      latestObservedRating: latestRating,
      limitations: ['Review velocity is a public reputation signal, not customer acquisition or revenue growth.', 'Linear extrapolation assumes historical collection and review behavior remain stable.', 'Sparse observations and irregular collection intervals reduce reliability.']
    } });
  } catch (error) { next(error); }
});

router.get('/predictions', async (req, res, next) => {
  try { await localStore.initialize(); res.json({ success: true, data: await localStore.listJSON('predictions') }); }
  catch (error) { next(error); }
});

router.post('/predictions/:businessId/review-growth', async (req, res, next) => {
  try {
    await localStore.initialize();
    const { businessId } = req.params;
    const observations = await localStore.listJSON(`businesses/${businessId}/history`);
    const forecast = forecastReviewGrowth(observations
      .filter((item) => item.reviewCount !== null && item.reviewCount !== undefined && Number.isFinite(Number(item.reviewCount)))
      .sort((a, b) => new Date(a.capturedAt) - new Date(b.capturedAt))
      .map((item) => ({ capturedAt: item.capturedAt, reviewCount: Number(item.reviewCount) })), req.body?.horizonDays || 30);
    const prediction = { predictionId: `${businessId}-review-growth-${Date.now()}`, entityId: businessId, predictionType: 'review_growth', generatedAt: new Date().toISOString(), forecast, status: forecast.status };
    await localStore.writeJSON(`predictions/${prediction.predictionId}.json`, prediction);
    res.json({ success: true, data: prediction });
  } catch (error) { next(error); }
});

export default router;
