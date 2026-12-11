import express from 'express';
import { leadCache } from './leads.js';
import { localStore } from '../storage/LocalFileStore.js';
import {
  buildOverview, buildMarketAnalysis, detectTrends, forecastReviewGrowth, scoreOpportunity, buildSentimentOverview, buildCompetitorComparisons
} from '../services/IntelligenceAnalyticsService.js';

const router = express.Router();

function currentLeads() {
  return Array.from(leadCache.values());
}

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

router.get('/overview', (req, res) => {
  res.json({ success: true, data: buildOverview(currentLeads()) });
});

router.get('/markets', (req, res) => {
  res.json({ success: true, data: buildMarketAnalysis(currentLeads(), {
    category: req.query.category, location: req.query.location
  }) });
});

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
    const snapshots = await localStore.listJSON('markets/snapshots');
    res.json({ success: true, data: detectTrends(snapshots) });
  } catch (error) { next(error); }
});

router.get('/sentiment', (req, res) => {
  res.json({ success: true, data: buildSentimentOverview(currentLeads()) });
});

router.get('/competitors', (req, res) => {
  res.json({ success: true, data: buildCompetitorComparisons(currentLeads(), req.query.businessId || null) });
});

router.get('/opportunities', (req, res) => {
  const opportunities = currentLeads().map((lead) => ({
    id: lead._id,
    businessName: lead.businessName,
    category: lead.businessCategory,
    location: lead.location,
    ...scoreOpportunity(lead)
  })).sort((a, b) => b.score - a.score);
  res.json({ success: true, data: opportunities });
});

router.get('/predictions', async (req, res, next) => {
  try {
    await localStore.initialize();
    res.json({ success: true, data: await localStore.listJSON('predictions') });
  } catch (error) { next(error); }
});

router.post('/predictions/:businessId/review-growth', async (req, res, next) => {
  try {
    await localStore.initialize();
    const { businessId } = req.params;
    const observations = await localStore.listJSON(`businesses/${businessId}/history`);
    const forecast = forecastReviewGrowth(observations
      .filter((item) => item.reviewCount !== null && item.reviewCount !== undefined && Number.isFinite(Number(item.reviewCount)))
      .sort((a, b) => new Date(a.capturedAt) - new Date(b.capturedAt))
      .map((item) => ({ capturedAt: item.capturedAt, reviewCount: Number(item.reviewCount) })),
      req.body?.horizonDays || 30);
    const prediction = {
      predictionId: `${businessId}-review-growth-${Date.now()}`,
      entityId: businessId,
      predictionType: 'review_growth',
      generatedAt: new Date().toISOString(),
      forecast,
      status: forecast.status
    };
    await localStore.writeJSON(`predictions/${prediction.predictionId}.json`, prediction);
    res.json({ success: true, data: prediction });
  } catch (error) { next(error); }
});

export default router;
