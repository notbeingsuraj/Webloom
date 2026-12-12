import test from 'node:test';
import assert from 'node:assert/strict';
import { buildOverview, buildMarketAnalysis, detectTrends, forecastReviewGrowth, scoreOpportunity, buildCompetitorComparisons } from './IntelligenceAnalyticsService.js';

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

test('opportunity scoring does not treat missing website data as a missing website', () => {
  const result = scoreOpportunity({ contact: {}, businessData: {}, analysis: {} });
  assert.equal(result.status, 'INSUFFICIENT_DATA');
  assert.equal(result.priority, 'unrated');
  assert.equal(result.score, 0);
  assert.match(result.disclaimer, /Missing data is not treated as a negative/);
});
test('opportunity scoring only penalizes an explicitly absent website', () => {
  const unknown = scoreOpportunity({ contact: {}, analysis: {} });
  const absent = scoreOpportunity({ websiteExists: false, contact: {}, analysis: {} });
  assert.equal(unknown.score, 0);
  assert.equal(absent.score, 35);
  assert.equal(absent.status, 'PARTIAL_EVIDENCE');
  assert.equal(absent.factors[0].id, 'website_missing');
});
test('competitor comparisons expose cohort sufficiency and robust medians', () => {
  const leads = [
    { _id: 'target', businessName: 'Target', businessCategory: 'Cafe', location: { city: 'Chandigarh' }, businessData: { rating: 4.2, reviewCount: 50 } },
    { _id: 'p1', businessName: 'Peer 1', businessCategory: ' cafe ', location: { city: 'chandigarh' }, businessData: { rating: 4, reviewCount: 20 } },
    { _id: 'p2', businessName: 'Peer 2', businessCategory: 'Cafe', location: { city: 'Chandigarh' }, businessData: { rating: 4.5, reviewCount: 40 } },
    { _id: 'p3', businessName: 'Peer 3', businessCategory: 'Cafe', location: { city: 'Chandigarh' }, businessData: { rating: 5, reviewCount: 60 } },
  ];
  const result = buildCompetitorComparisons(leads, 'target');
  assert.equal(result.status, 'COMPARABLE_COHORT_AVAILABLE');
  assert.equal(result.peerCount, 3);
  assert.equal(result.peerMedianRating, 4.5);
  assert.equal(result.targetPercentile.rating, 33);
});
test('competitor comparison refuses to label a tiny cohort sufficient', () => {
  const result = buildCompetitorComparisons([
    { _id: 'target', businessCategory: 'Cafe', location: { city: 'Chandigarh' } },
    { _id: 'peer', businessCategory: 'Cafe', location: { city: 'Chandigarh' } },
  ], 'target');
  assert.equal(result.status, 'INSUFFICIENT_PEERS');
  assert.equal(result.cohortQuality.sufficientForDirectionalComparison, false);
});
