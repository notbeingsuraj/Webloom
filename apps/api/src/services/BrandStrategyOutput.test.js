import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBrandStrategyContext, normalizeBrandStrategy } from './BrandStrategyOutput.js';

const canonical = {
  identity: { name: 'North Star Cafe', address: '12 Main Road', phone: '+911234567890', website: 'https://example.com', addressComponents: { city: 'Ludhiana' } },
  business: { category: 'Cafe', description: 'Independent cafe', services: ['Coffee', 'Breakfast'], hours: null },
  reputation: { rating: 4.4, reviewCount: 120 },
};

test('brand context is compact and excludes raw reviews and provider traces', () => {
  const data = {
    facts: Array.from({ length: 50 }, (_, i) => `fact ${i}`),
    reviews: Array.from({ length: 100 }, () => ({ text: 'raw review text' })),
    source: { providers: { secretTrace: 'must not be passed to the model' } },
    trustSignals: ['120 reviews', { signal: 'rating', verified: true }],
  };
  const context = buildBrandStrategyContext(data, canonical);
  assert.equal(context.business.name, 'North Star Cafe');
  assert.equal(context.business.category, 'Cafe');
  assert.ok(context.evidence.facts.length <= 20);
  assert.ok(!JSON.stringify(context).includes('raw review text'));
  assert.ok(!JSON.stringify(context).includes('secretTrace'));
});

test('normalizes optional DNA sections without inventing factual claims', () => {
  const context = buildBrandStrategyContext({
    facts: ['The cafe serves coffee and breakfast.'],
    trustSignals: [{ signal: 'rating', value: '4.4', verified: true }],
  }, canonical);
  const output = normalizeBrandStrategy({
    businessIdentity: { name: 'wrong model name', category: 'wrong category' },
    audience: { primary: 'Local breakfast customers' },
    positioning: { statement: 'For local breakfast customers, North Star Cafe is a neighborhood cafe.' },
    conversionStrategy: { primaryCTA: { text: 'View the menu' } },
    services: { core: ['Coffee', 'Premium catering'] },
    competitiveAdvantages: [{ advantage: 'Best cafe in the city', verified: true, evidence: 'No source supports this claim.' }],
    trustSignals: [
      { signal: 'award', value: 'unverified', verified: false },
      { signal: 'rating', value: '99', verified: true },
      { signal: 'rating', value: '4.4', verified: true },
    ],
  }, canonical, context);
  assert.equal(output.businessIdentity.name, 'North Star Cafe');
  assert.equal(output.businessIdentity.category, 'Cafe');
  assert.equal(output.audience.primary.segment, 'Local breakfast customers');
  assert.deepEqual(output.customerIntent, []);
  assert.deepEqual(output.services.core, ['Coffee']);
  assert.equal(output.competitiveAdvantages[0].verified, false);
  assert.equal(output.trustSignals.length, 1);
  assert.equal(output.conversionStrategy.primaryCTA.action, 'View the menu');
});

test('rejects output without a usable primary audience or positioning statement', () => {
  const base = {
    businessIdentity: {}, audience: { primary: {} }, positioning: { statement: 'Positioning' },
    conversionStrategy: { primaryCTA: { text: 'Contact us' } },
  };
  assert.throws(() => normalizeBrandStrategy(base, canonical), /audience.primary.segment/);
  assert.throws(() => normalizeBrandStrategy({ ...base, audience: { primary: { segment: 'Customers' } }, positioning: {} }, canonical), /positioning.statement/);
});

test('trims oversized evidence context without throwing', () => {
  const data = {
    facts: Array.from({ length: 20 }, (_, i) => `fact-${i}-${'x'.repeat(1800)}`),
    trustSignals: Array.from({ length: 12 }, (_, i) => ({ signal: `signal-${i}`, value: 'verified', verified: true })),
  };
  const context = buildBrandStrategyContext(data, canonical);
  assert.ok(JSON.stringify(context).length <= 18000);
  assert.ok(context.evidence.facts.length < 20);
});
