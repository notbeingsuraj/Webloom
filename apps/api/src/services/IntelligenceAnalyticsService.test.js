import test from 'node:test';
import assert from 'node:assert/strict';
import { buildOverview, buildMarketAnalysis, detectTrends, forecastReviewGrowth, scoreOpportunity } from './IntelligenceAnalyticsService.js';

test('overview aggregates only observed local businesses', () => {
  const result = buildOverview([{ _id: '1', businessName: 'A', businessCategory: 'Cafe', location: { city: 'Chandigarh' }, businessData: { rating: 4.5, reviewCount: 12 } }]);
  assert.equal(result.totals.businesses, 1);
  assert.equal(result.quality.averageRating, 4.5);
  assert.equal(result.topCategories[0].name, 'Cafe');
});

test('market analysis filters category and location', () => {
  const leads = [
    { businessCategory: 'Cafe', location: { city: 'Chandigarh' }, businessData: { rating: 4 } },
    { businessCategory: 'Salon', location: { city: 'Mohali' }, businessData: { rating: 5 } }
  ];
  assert.equal(buildMarketAnalysis(leads, { category: 'cafe' }).observedBusinessCount, 1);
  assert.equal(buildMarketAnalysis(leads, { location: 'Mohali' }).observedBusinessCount, 1);
});

test('trend detection refuses to infer a trend from one snapshot', () => {
  assert.equal(detectTrends([{ capturedAt: '2026-01-01', businesses: { Cafe: 3 } }]).status, 'INSUFFICIENT_HISTORICAL_DATA');
});

test('trend detection compares saved category counts', () => {
  const result = detectTrends([
    { capturedAt: '2026-01-01', businesses: { Cafe: 2 } },
    { capturedAt: '2026-02-01', businesses: { Cafe: 3 } }
  ]);
  assert.equal(result.signals[0].changePercent, 50);
});

test('forecast requires at least three historical observations', () => {
  assert.equal(forecastReviewGrowth([{ reviewCount: 2 }, { reviewCount: 4 }]).status, 'INSUFFICIENT_HISTORICAL_DATA');
});

test('forecast returns a deterministic regression estimate with sufficient data', () => {
  const result = forecastReviewGrowth([{ reviewCount: 10 }, { reviewCount: 12 }, { reviewCount: 14 }], 30);
  assert.equal(result.status, 'OK');
  assert.equal(result.forecastReviewCount, 16);
});

test('opportunity scoring returns evidence and a bounded score', () => {
  const result = scoreOpportunity({ contact: {}, businessData: { rating: 3.5, reviewCount: 50 }, analysis: { audit: { overallScore: 3 } } });
  assert.ok(result.score >= 0 && result.score <= 100);
  assert.ok(result.evidence.length > 0);
});
