import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeReviews } from './ReviewIntelligenceService.js';

test('calculates review metrics from dated samples and suppresses financial overclaims', () => {
  const asOf = '2026-12-12T12:00:00.000Z';
  const reviews = Array.from({ length: 12 }, (_, index) => ({
    rating: index < 8 ? 5 : 2,
    text: index < 8 ? 'Helpful staff and great service' : 'Long waiting time and expensive',
    date: new Date(Date.parse(asOf) - (index * 5 + 1) * 86400000).toISOString(),
  }));
  const result = analyzeReviews(reviews, { asOf });
  assert.equal(result.sample.dated, 12);
  assert.equal(result.sample.rated, 12);
  assert.equal(result.reputation.sampleAverageRating, 4);
  assert.ok(result.forecast);
  assert.equal(result.forecast.basis, 'dated_scraped_review_sample');
  assert.match(result.forecast.warning, /not a forecast of total Google review-count growth or revenue/);
  assert.ok(result.topics.some((topic) => topic.topic === 'service'));
});

test('deduplicates overlapping scraper review arrays before calculating sample metrics', () => {
  const review = { author: 'A', rating: 5, text: 'Excellent service', date: '2026-12-01T10:00:00Z' };
  const result = analyzeReviews([review, { ...review }], { asOf: '2026-12-12T12:00:00Z', overallRating: 4.1, overallReviewCount: 100 });
  assert.equal(result.sample.collected, 1);
  assert.equal(result.sample.duplicatesRemoved, 1);
  assert.equal(result.reputation.sampleVsSnapshotDelta, 0.9);
});

test('does not forecast from a small or undated sample', () => {
  const result = analyzeReviews([{ rating: 5, text: 'good' }, { rating: 1, text: 'bad' }], { asOf: '2026-12-12T12:00:00Z' });
  assert.equal(result.forecast, null);
  assert.equal(result.confidence, 'insufficient');
  assert.equal(result.activity.peakReviewPostingHour, null);
});

test('uses scrape-relative dates against the supplied scrape timestamp', () => {
  const result = analyzeReviews([{ rating: 5, text: 'excellent', date: '2 weeks ago', collectedAt: '2026-12-12T12:00:00Z' }], { asOf: '2027-01-12T12:00:00Z' });
  assert.equal(result.sample.dated, 1);
  // Relative dates remain anchored to original collection time on later refreshes.
  assert.equal(result.sample.lastReviewAt, '2026-11-28T12:00:00.000Z');
});
