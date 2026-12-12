# Webloom 3.0 — Business Intelligence & Growth Audit Platform

## Product positioning

**Webloom is an evidence-led business intelligence platform that helps owners, consultants, analysts and agencies understand business health, customer signals, competitive position, growth opportunities and operational risks.**

It is not a cold-calling website or a sales prospecting CRM. A business record is an auditable research subject, not a lead to contact.

## Primary users

- Business owners and operators evaluating performance and improvement priorities.
- Consultants and advisory firms preparing structured business audits.
- Agencies assessing digital maturity, reputation and growth opportunities.
- Analysts comparing businesses and local market signals.
- Investors and acquisition researchers conducting preliminary public-information screening. Webloom is not a substitute for financial, legal or commercial due diligence.

## Core workflow

1. Add a business using a Google Maps URL, website URL or supported import.
2. Collect business identity, location, contact, website, reputation and available public signals.
3. Validate fields and preserve provenance, source and confidence.
4. Generate an evidence-led business audit.
5. Inspect health, growth opportunity, decline risk, customer hypotheses, market peers and digital maturity.
6. Add explicit financial inputs to model conservative, base and optimistic scenarios.
7. Track timestamped observations and generate directional forecasts when history is sufficient.
8. Save and export an audit report; repeat research to measure change.

## Intelligence modules

### Business health
- Overall health index built from available digital maturity, reputation, profile completeness and customer evidence coverage.
- Dimension scores must show evidence and missing-data limitations.
- Never silently treat missing evidence as a zero score.

### Growth intelligence
- Identify observable opportunity gaps and strengths.
- Prioritize by potential impact, implementation effort, time horizon and confidence.
- Distinguish an opportunity-priority index from a statistical forecast or revenue estimate.

### Decline and risk intelligence
- Surface warning signals such as low public ratings, negative review balance, missing digital channels and weak evidence coverage.
- A single snapshot may indicate a risk signal but cannot establish a decline trend.
- Historical trend claims require repeated, timestamped observations.

### Customer intelligence
- Summarize available public review themes and sentiment.
- Infer possible customer segments from review themes, services and category context.
- Mark inferred segments as hypotheses; do not claim verified demographics or purchase behavior without first-party data.

### Market and competitor intelligence
- Compare saved businesses by category, geography, rating and review volume.
- Label workspace peers as peer benchmarks unless competitor relationships have been independently established.
- Saved listing counts are not total market size, demand or market share.

### Financial scenario modelling
- Accept user-supplied monthly transactions, average transaction value, gross margin, operating costs and currency.
- Calculate transparent conservative, base and optimistic sensitivities.
- Clearly disclose fixed assumptions. Do not infer private revenue or profitability from public listings.

### Forecasting
- Forecast public review-count direction from timestamped observations only when the minimum observation threshold is met.
- Label review velocity as a reputation momentum proxy, not customer acquisition or revenue growth.
- Do not fabricate confidence intervals when calibration data is insufficient.

### Digital and brand audit
- Reuse existing digital audit, reputation and Brand DNA services.
- Keep AI-generated interpretations separate from verified business facts.
- Preserve deterministic validation and provenance boundaries.

## Evidence contract

Every generated insight should carry:
- `classification`: verified, observed_signal, inferred, user_provided, modelled, or data_gap.
- `evidence`: the source facts or observations that support it.
- `assumptions`: explicit assumptions used in the analysis.
- `confidence`: calibrated label or numeric value; do not imply precision unsupported by the data.
- `impact`, `effort` and `timeHorizon` where the insight is an action.
- `limitations`: what the evidence cannot establish.

AI must not upgrade `ai_generated` facts to verified provenance. Deterministic scoring and calculations should be used where possible; NVIDIA is retained as the configured AI provider for interpretation and enrichment.

## Scoring methodology

- Business health is the mean of available, explicitly measured dimensions. Unavailable dimensions are excluded and disclosed.
- Growth potential is an opportunity-priority indicator based on identified gaps and positive observable signals. It is not a forecast of revenue or guaranteed growth.
- Decline risk is a weighted index of observed warning signals. It does not prove a future decline.
- Profile completeness measures the coverage of key identity, contact and reputation fields.
- All scores are screening aids, not audited financial or operational ratings. Methodology versions must be persisted with audit snapshots.

## Architecture constraints

- Local-first application.
- Local filesystem persistence through `LocalFileStore`.
- No Docker, database server, Redis or hosted database requirement.
- Google Maps scraping uses the locally installed `gosom/google-maps-scraper` binary.
- NVIDIA remains the sole configured AI provider unless the product owner explicitly changes that constraint.
- Historical business observations and audit snapshots must remain timestamped and reproducible.

## Non-goals

- Cold-calling automation, outreach sequences or contact prioritization as the core product.
- Fabricated revenue, valuation, demographic or market-size estimates.
- Presenting scraped listing counts as market share.
- Claiming a business is growing or declining from one snapshot.
- Treating category/location peers as confirmed competitors without evidence.

## Delivery phases

1. Reposition navigation, dashboard, intake and business portfolio around audits.
2. Unify business audit data and evidence contracts.
3. Implement health, growth opportunity and risk scoring plus historical trajectories.
4. Surface customer and market intelligence with explicit inference labels.
5. Add financial scenarios, audit snapshots and report-ready outputs.
6. Verify API, UI, tests, local persistence and deployment compatibility.
