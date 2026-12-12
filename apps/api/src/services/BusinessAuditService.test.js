import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBusinessAudit, buildFinancialScenario } from './BusinessAuditService.js';

function sampleLead(overrides = {}) {
  return {
    _id: 'business-1',
    businessName: 'Sample Cafe',
    businessCategory: 'Cafe',
    location: { city: 'Chandigarh', address: 'Sector 17, Chandigarh' },
    contact: { website: null, phone: null },
    businessData: { rating: 4.5, reviewCount: 84, reputation: {
      rating: 4.5, reviewCount: 84,
      reviews: [{ text: 'Friendly staff and great coffee', rating: 5 }],
      themes: [{ theme: 'friendly staff', confidence: 0.8, reviewCount: 4 }],
      sentiment: { positive: 8, neutral: 2, negative: 1 }
    } },
    analysis: { businessData: { identity: { name: 'Sample Cafe', category: 'Cafe' }, services: ['coffee', 'breakfast'], facts: ['Public rating observed'], unknowns: [] }, audit: { overallScore: 7.5 } },
    ...overrides,
  };
}

test('business audit returns transparent scores and evidence-backed sections', () => {
  const audit = buildBusinessAudit(sampleLead());
  assert.equal(audit.businessId, 'business-1');
  assert.equal(audit.overall.classification, 'evidence_based_assessment');
  assert.ok(audit.overall.healthScore >= 0 && audit.overall.healthScore <= 100);
  assert.ok(audit.overall.growthPotentialScore >= 0 && audit.overall.growthPotentialScore <= 100);
  assert.ok(audit.overall.declineRiskScore >= 0 && audit.overall.declineRiskScore <= 100);
  assert.ok(audit.customerIntelligence.segments.length > 0);
  assert.ok(audit.growthIntelligence.opportunities.length > 0);
  assert.ok(audit.limitations.some((item) => item.includes('not a forecast')));
});

test('missing financial evidence is not fabricated', () => {
  const audit = buildBusinessAudit(sampleLead({ businessData: {}, contact: {} }));
  assert.equal(audit.financialIntelligence.status, 'INPUT_REQUIRED');
  assert.equal(audit.financialIntelligence.revenue, undefined);
});

test('decline risk reflects negative public signals without claiming a trend', () => {
  const lead = sampleLead({ businessData: { rating: 2.8, reviewCount: 12, reputation: { rating: 2.8, reviewCount: 12, reviews: [], themes: [], sentiment: { positive: 1, neutral: 1, negative: 7 } } } });
  const audit = buildBusinessAudit(lead);
  assert.ok(audit.riskIntelligence.score >= 50);
  assert.equal(audit.riskIntelligence.status, 'ATTENTION_REQUIRED');
  assert.ok(audit.riskIntelligence.signals.some((item) => item.title.includes('rating')));
});

test('financial scenarios require inputs and use only supplied assumptions', () => {
  assert.equal(buildFinancialScenario({}).status, 'INPUT_REQUIRED');
  const result = buildFinancialScenario({ monthlyTransactions: 100, averageTransactionValue: 500, grossMarginPercent: 40, monthlyOperatingCosts: 12000, currency: 'INR' });
  assert.equal(result.status, 'SCENARIO_READY');
  assert.equal(result.scenarios[1].monthlyRevenue, 50000);
  assert.equal(result.breakEvenRevenue, 30000);
});

test('financial margin above 100 percent is rejected', () => {
  assert.throws(() => buildFinancialScenario({ monthlyTransactions: 1, averageTransactionValue: 1, grossMarginPercent: 101, monthlyOperatingCosts: 0 }), /between 0 and 100/);
});

test('unknown website status is not reported as a confirmed missing website', () => {
  const audit = buildBusinessAudit(sampleLead({ contact: { website: null }, businessData: {}, analysis: { businessData: { identity: { name: 'Sample Cafe' } } } }));
  assert.ok(audit.growthIntelligence.opportunities.some((item) => item.title.includes('Verify the business website')));
  assert.ok(!audit.growthIntelligence.opportunities.some((item) => item.title.includes('Establish a measurable digital conversion channel')));
  const digitalFactor = audit.growthIntelligence.scoreFactors.find((item) => item.name === 'Digital channel foundation');
  assert.equal(digitalFactor.score, null);
  assert.match(digitalFactor.evidence[0], /status is unknown/);
});
test('explicitly confirmed website absence can create a website opportunity', () => {
  const audit = buildBusinessAudit(sampleLead({ websiteExists: false, contact: { website: null } }));
  assert.ok(audit.growthIntelligence.opportunities.some((item) => item.title.includes('Establish a measurable digital conversion channel')));
});
