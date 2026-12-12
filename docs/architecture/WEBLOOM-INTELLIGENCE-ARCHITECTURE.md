# Webloom Intelligence Architecture

Status: approved direction; implementation is incremental and remains behind the feature branch.
Last updated: 2026-12-12.

## Product boundary

Webloom is a business intelligence and digital growth audit workspace. It is not a lead list with an LLM summary. Its core output is a set of evidence-backed observations, explicit unknowns, comparable peer context, and prioritized actions.

## Runtime constraints

- Node.js / Express backend and the existing React frontend.
- Local-first persistence through the existing LocalFileStore. No mandatory SQL/NoSQL database.
- No Docker dependency for local development.
- Keep the configured NVIDIA-only AI provider chain. AI is an optional interpretation/enrichment layer, not a factual data source.
- Provider adapters must be replaceable and must report configured, reachable, usable, degraded, and unavailable states separately.

## Logical architecture

1. **Input and identity**
   - Accept a website URL, business name, location, or a provider-specific place reference.
   - Parse identifiers and coordinates deterministically where possible.
   - Do not equate a search query with a resolved business entity.
2. **Acquisition adapters**
   - Acquire from the business's official website, user-supplied material, licensed/official APIs, and permitted open datasets.
   - Every adapter returns a typed acquisition result: status, records, source, retrievedAt, diagnostics, and limitations.
   - Empty results are normal outcomes; timeouts and transient provider failures are distinct outcomes.
3. **Normalization and entity resolution**
   - Normalize phones, URLs, categories, hours, addresses, coordinates, and review observations into canonical shapes.
   - Resolve candidates using place/provider identifiers, name, address, phone, website, and coordinates.
   - Reject mismatched candidates rather than merging the best-looking record.
4. **Evidence ledger**
   - Preserve field-level value, source, source URL or identifier, retrieval time, extraction method, confidence, and provenance.
   - Keep facts, inferred hypotheses, AI interpretations, and recommendations in distinct namespaces.
   - Missing/invalid values are abstentions, never values that compete with real observations.
   - Conflicts must preserve both observations and record the resolution reason.
5. **Analysis modules**
   - Website quality and technical diagnostics.
   - Local discoverability and public reputation.
   - Brand positioning and messaging.
   - Comparable peer and competitor context.
   - Market and category observations.
6. **Decision intelligence**
   - Opportunity scores are explainable prioritization heuristics, not probabilities or revenue forecasts.
   - Every score exposes methodology version, contributing factors, evidence coverage, sample size, confidence, and limitations.
   - A score with inadequate evidence must return an explicit insufficient-data state.
7. **Workspace and reporting**
   - Save immutable, timestamped audit snapshots.
   - Compare snapshots using stable entity IDs and schema versions.
   - Support client portfolios, action ownership, report export, and re-audits in later milestones.

## Canonical observation contract

A factual observation should carry:

- fieldPath
- value
- sourceId and provider
- retrievedAt
- provenance (user_provided, verified, discovered, identified, inferred, ai_generated)
- confidence in the inclusive range 0..1
- extractionMethod
- freshness or a derivable expiry policy
- optional evidence excerpt, subject to source licensing and privacy constraints

Do not silently upgrade AI-generated content to verified. Confidence must be evaluated against held-out labeled examples, not chosen to make a dashboard look authoritative.

## Acquisition status contract

Use explicit states such as:

- success: one or more usable records were acquired.
- partial: some fields were acquired, with known gaps.
- no_results: acquisition completed but no matching record was returned.
- unavailable: provider is not configured or not reachable.
- timeout: provider exceeded its bounded deadline.
- rate_limited: provider refused the request due to quota or throttling.
- invalid_input: input failed deterministic validation.
- error: unexpected provider or adapter failure.

Fallback orchestration should continue after no_results and recoverable unavailable outcomes. It should not retry invalid_input; retries must be bounded and limited to transient errors.

## Scoring and data science standards

- Keep scoring functions deterministic and independently testable.
- Version every scoring methodology.
- Separate observed features from missing features. Never interpret absence of a field as proof of absence of the underlying business fact.
- Use peer cohorts with explicit category/location criteria, minimum sample sizes, and missing-value exclusion.
- Prefer medians and distributions over averages alone when outliers are likely.
- Do not describe a workspace sample as market share or total addressable market.
- Use time-based and business-level train/test splits for predictive work.
- Track extraction precision/recall, confidence calibration, abstention quality, false entity merges, evidence coverage, and unsupported-claim rate.
- Do not introduce predictive models until a sufficiently large, labeled, permissioned dataset exists.

## Security and compliance gates

- Treat user-supplied URLs as untrusted input. Website fetchers must defend against SSRF, private/link-local IP ranges, DNS rebinding, redirects to internal hosts, oversized responses, unsupported protocols, and excessive timeouts.
- Never fetch arbitrary local network resources or cloud metadata endpoints.
- Apply response-size limits, content-type allowlists, redirect limits, and per-host concurrency limits.
- Respect each source's terms, attribution, retention, and redistribution restrictions.
- Google Maps Platform policies prohibit scraping/exporting Maps content for use outside permitted services and restrict storing business names, addresses, and reviews. A public Maps URL or a working scraper does not grant a license to persist or redistribute that content. Commercial use requires a compliant source strategy and policy review.
- Avoid storing personal data from reviewers unless there is a documented lawful purpose and retention policy. Prefer aggregate review analysis.

## Implementation milestones

### M0 — Reliability and factual integrity
- [x] Empty scraper results have a non-exception status.
- [x] Normalize category and hours values before canonical writes.
- [x] Reject empty observations and compare structured values deterministically.
- [x] Distinguish unknown website status from verified absence in audit scoring.
- [x] Expose score methodology, evidence factors, and evidence coverage.
- [x] Add peer cohort sufficiency, medians, and percentile context.
- [x] Execute API test suite in GitHub Actions; the 35-test baseline passed before the expanded crawler regression suite.
- [ ] Add representative acquisition fixtures and entity-resolution false-positive tests.
- [ ] Add representative acquisition fixtures and entity-resolution false-positive tests.

### M1 — Deterministic website audit (partial implementation)
- [x] Build an SSRF-safe fetch boundary with DNS validation/pinning, redirect revalidation, response-size and timeout limits.
- [x] Extract title, description, canonical URL, robots directives, headings, links, viewport, language, structured data, and selected security headers.
- [x] Add a bounded same-origin crawler (maximum 25 pages, depth 2, concurrency 3) and detect failed internal page fetches.
- [x] Add static accessibility signals for form labels, button names, main landmark, heading hierarchy, and image alt attributes.
- [x] Persist timestamped local audit snapshots and compare page scores, finding regressions, and broken-link changes.
- [ ] Add robots.txt and sitemap.xml parsing, contact affordance extraction, and evidence selectors/excerpts.
- [ ] Add browser-backed Lighthouse/PageSpeed lab metrics. Static HTML heuristics must not be presented as measured performance or WCAG conformance.
- [ ] Add a browser-based axe/WCAG audit; current accessibility checks are source-level heuristics only.

### M2 — Comparable market and competitor intelligence
- [ ] Normalize peer cohorts by category, geography, and business type.
- [ ] Expose sample sizes, medians, quantiles, outliers, and cohort quality.
- [ ] Add a provider-backed competitor discovery interface using licensed/permissioned sources.
- [ ] Require explicit entity-resolution thresholds and human review for ambiguous matches.

### M3 — Reputation intelligence
- [ ] Analyze only review text legitimately supplied by the user or acquired through permitted sources.
- [ ] Show analyzed sample count separately from total public review count.
- [ ] Add multilingual handling and theme stability checks.
- [ ] Disclose sampling bias and avoid inferring customer demographics.

### M4 — Longitudinal intelligence
- [ ] Store immutable audit snapshots and schema versions.
- [ ] Detect changes only when comparable observations exist.
- [ ] Use robust baselines and minimum observation counts for anomaly alerts.
- [ ] Keep review velocity distinct from revenue, customer acquisition, and business growth.

### M5 — Client operating workspace
- [ ] Client portfolios and role-based access.
- [ ] Action plans with owners, due dates, and status history.
- [ ] Branded report exports and shareable client views.
- [ ] Scheduled re-audits and integration adapters.

## Release gates

A milestone is not complete because the code compiles. It must include:
1. Unit tests for deterministic logic.
2. Integration tests for provider contracts and fallback behavior.
3. Negative tests for malformed input, timeouts, empty data, and entity mismatches.
4. Security review for network-facing acquisition code.
5. A reproducible sample report with evidence and limitations.
6. Measured regression results against a labeled fixture set.
