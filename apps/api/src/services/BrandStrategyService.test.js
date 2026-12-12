import test from 'node:test';
import assert from 'node:assert/strict';
import BrandStrategyService from './BrandStrategyService.js';

test('Brand DNA fallback is complete and explicitly marked as evidence fallback', () => {
  const fallback = BrandStrategyService.buildFallbackBrandDNA({
    businessName: 'Northside Dental',
    businessCategory: 'Dental clinic',
    location: { city: 'Chandigarh' },
    services: ['Dental cleaning', 'Root canal'],
    trustSignals: [{ type: 'rating', value: 4.6, verified: true, source: 'public profile' }],
  }, { category: 'RATE_LIMITED', httpStatus: 429 });

  assert.equal(BrandStrategyService.validateBrandStrategy(fallback), true);
  assert.equal(fallback.metadata.generationMode, 'evidence_fallback');
  assert.equal(fallback.businessIdentity.name, 'Northside Dental');
  assert.equal(fallback.audience.primary.demographics.ageRange, null);
  assert.ok(fallback.audienceInsights.prioritySegments.length > 0);
  assert.equal(fallback.metadata.providerFailure.httpStatus, 429);
});

test('Brand DNA fallback does not invent competitive advantages or financial facts', () => {
  const fallback = BrandStrategyService.buildFallbackBrandDNA({
    businessName: 'Sample Services',
    businessCategory: 'Home services',
  });
  assert.deepEqual(fallback.competitiveAdvantages, []);
  assert.equal(fallback.audience.primary.demographics.income, null);
  assert.ok(fallback.metadata.limitations.includes('No financial or demographic facts were fabricated'));
});
