import test from 'node:test';
import assert from 'node:assert/strict';
import { createCandidatesFromRecord } from './FieldCandidate.js';

test('scraped review arrays become a ratings.reviews candidate', () => {
  const reviews = [
    { rating: 5, text: 'Excellent service', date: '2 days ago' },
    { rating: 2, text: 'Long wait', date: '2026-12-01T10:30:00Z' },
  ];
  const candidates = createCandidatesFromRecord({ business: { name: 'Example Cafe' }, reviews }, 'discovered');
  const reviewCandidate = candidates.find((candidate) => candidate.fieldPath === 'ratings.reviews');
  assert.ok(reviewCandidate);
  assert.deepEqual(reviewCandidate.normalizedValue, reviews);
});

test('empty review arrays do not create empty profile candidates', () => {
  const candidates = createCandidatesFromRecord({ business: { name: 'Example Cafe' }, reviews: [] }, 'discovered');
  assert.equal(candidates.some((candidate) => candidate.fieldPath === 'ratings.reviews'), false);
});
