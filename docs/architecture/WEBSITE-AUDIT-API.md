# Website Audit API

The website audit is a deterministic, local-first technical snapshot and bounded same-origin crawler. It does not use an AI model to fabricate technical measurements.

## Endpoints

### Single-page audit

`POST /api/digital-audit/website`

Request:

```json
{
  "websiteUrl": "https://example.com"
}
```

Returns one page's technical findings, weighted score, score methodology, evidence summaries, metadata, and explicit limitations.

### Bounded site crawl

`POST /api/digital-audit/website/crawl`

Request:

```json
{
  "websiteUrl": "https://example.com",
  "maxPages": 10
}
```

- Same-origin HTML links only.
- Maximum 25 pages, depth 2, concurrency 3.
- Redirects are revalidated and a crawl cannot follow redirects outside the original site origin.
- Failed internal page fetches and non-success HTTP responses are reported as broken-link candidates.
- Results are stored under the configured `WEBLOOM_DATA_DIR/website-audits` directory.

### Audit history

`GET /api/digital-audit/website/history?websiteUrl=https%3A%2F%2Fexample.com&limit=20`

Returns the latest local snapshots for the site's origin. The limit is clamped to 1–50.

## Finding contract

Each finding contains:
- `id`: stable check identifier.
- `title`: human-readable check.
- `severity`: high, medium, or low.
- `status`: pass, warning, or fail.
- `evidence`: observed response or HTML signal.
- `recommendation`: practical remediation.

The page score uses `weighted-static-checks-v1`; it is a prioritization aid, not a Google ranking score.

## Snapshot comparisons

When a previous snapshot exists, the crawler reports:
- added and removed pages;
- page-score changes and score drops of at least 10 points;
- checks that changed from pass to warning/fail;
- newly observed and resolved broken-link candidates.

Comparisons are only between bounded crawl snapshots. Changes in content, crawl coverage, transient network responses, and methodology can affect results.

## Security boundaries

- HTTP/HTTPS only; standard ports only.
- Local, private, reserved, and IP-literal destinations are rejected.
- DNS answers are checked and the selected address is pinned for each request.
- Redirect targets are revalidated; crawler redirects must remain same-origin.
- Response size is capped at 1.5 MB; request timeout is 8 seconds; redirects are capped at four.
- The crawler does not fetch external links, scripts, stylesheets, images, or documents.

## Important limitations

- HTML parsing uses deterministic source-level heuristics, not a browser DOM.
- JavaScript-rendered content may be missed.
- Accessibility signals are not a WCAG conformance audit. Computed contrast, keyboard operation, accessible-name computation, and rendered states need browser-based testing.
- No Core Web Vitals or Lighthouse/PageSpeed lab metrics are measured yet.
- Robots.txt and sitemap.xml are not parsed yet.
- Broken-link results cover same-origin HTML page links, not every asset or external link.
