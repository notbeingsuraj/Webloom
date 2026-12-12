# Webloom Product & Market Research — December 2026

## Executive direction
Position Webloom as a **business intelligence and digital growth audit workspace** for consultants, agencies, operators, and business owners. Its differentiator should be evidence quality, diagnosis, and prioritized action, not another lead scraper or vanity-score dashboard.

## Market signals
- BrightLocal's 2025 SMB survey reports 72% of SMBs see SEO as medium-to-high impact, 40% have a dedicated website, and 54% manage marketing themselves. This supports plain-language audits that explain what is missing and what to do next. https://www.brightlocal.com/research/smb-marketing-2025/
- BrightLocal's 2026 report says 61% of consumers begin local-business discovery with Google and 47% avoid businesses with fewer than 20 reviews. Reputation and discoverability need to be first-class audit dimensions. https://www.brightlocal.com/research/smb-marketing-report/
- WordStream's 2026 SMB report identifies traffic generation (42%), content creation (32%), and algorithm changes (28%) as leading SEO challenges. Prioritize findings by impact, effort, confidence, and evidence. https://www.wordstream.com/blog/smb-website-trends-report-2026
- Duda's 2024 SMB survey reports 88% consider integrations important and 43% cite training/implementation as a major challenge. Reports, workflows, and integrations matter more than another isolated score. https://4790854.fs1.hubspotusercontent-na1.net/hubfs/4790854/2024%20What%20SMB%20wants%20from%20their%20websites%20-%20Duda.pdf

## Competitive landscape (directional, not market-share analysis)
| Category | Examples | Expected strength | Webloom opportunity |
|---|---|---|---|
| Local SEO/reputation | BrightLocal, Whitespark | Listings, local visibility, reviews | Explain cross-channel evidence and business impact |
| Listings/reputation suites | Yext, Birdeye | Multi-location consistency, review workflows | Audit-to-remediation workflow |
| SEO suites | Semrush, Ahrefs | Competitive research, keyword/site diagnostics | Make insights accessible to SMB operators |
| Website diagnostics | Lighthouse, PageSpeed Insights | Reproducible technical checks | Combine technical, brand, reputation, and market context |

## Product roadmap
### P0: Trustworthy research
- Typed normalization for categories, hours, addresses, phones, URLs, coordinates.
- Empty-result semantics, provider diagnostics, bounded retries only for transient failures.
- Evidence ledger: source, retrieval time, confidence, freshness, and conflicts.
- Regression fixtures for Indian SMBs, ambiguous place URLs, transliterated names, and sparse listings.
- Quality gates that prevent unsupported claims from reaching reports.

### P1: Business audit intelligence
- Website: performance, mobile usability, accessibility, metadata, schema, indexability, broken links, security headers.
- Brand: positioning clarity, service clarity, voice consistency, identity/contact consistency.
- Local discoverability: NAP consistency, category coverage, location pages, review volume/velocity/themes.
- Conversion readiness: CTA clarity, booking/contact friction, trust proof, forms, mobile conversion path.
- Social presence: public profile completeness and recency, where evidence is available.

### P2: Data science
- Evidence-weighted opportunity score with calibrated confidence.
- Review topic/sentiment clustering with sample-size disclosure.
- Competitor benchmarking by comparable geography and business category.
- Change/anomaly detection for reviews, ratings, and website regressions.
- Before/after measurement and experiment tracking.

### P3: Workflow
- Client workspaces, roles, approvals, task ownership, due dates.
- Branded reports and shareable client views.
- Integrations and scheduled re-audits.

## Data-science guardrails
- Separate facts, estimates, hypotheses, and recommendations.
- Never use provider data for model training where terms prohibit it.
- Track field precision/recall, confidence calibration, abstention quality, and unsupported-claim rate.
- Use business-level and time-based holdouts to prevent leakage.
- Disclose sample sizes and uncertainty; do not imply causation without a defensible experiment.

## Acquisition and compliance
Google Maps Platform policies prohibit exporting, extracting, or scraping Maps content for use outside its services and restrict storage of business names, addresses, and reviews. Technical availability of a scraper does not establish rights to persist or redistribute its output. Review provider-specific terms and use compliant APIs/open datasets with required attribution, retention, and licensing rules. https://developers.google.com/maps/faq

## Success metrics
- Extraction: field precision/recall, valid-record rate, abstention rate, duplicate rate.
- Trust: unsupported-claim rate, evidence coverage, conflict rate, freshness coverage.
- Reliability: provider success/fallback rate, p50/p95 latency, cost per completed audit.
- Value: actionable-finding rate, accepted/completed actions, repeat-audit retention, report-share rate.
- Commercial: activation-to-first-audit, trial-to-paid, workspace expansion, segment retention.

## Next research sprint
Validate the top three customer segments (solo consultants, boutique agencies, SMB operators) through 10–15 interviews each; compare competitor plans and workflow depth; test willingness to pay against client-reporting time saved and revenue impact. Do not set pricing from feature counts alone.
