# ADR-0010: Crawler: undici + cheerio, no headless browser in v1

- **Date:** 2026-10-01
- **Status:** Accepted

## Context
Scans fetch up to thousands of pages; public scans must be cheap; the crawler is an SSRF risk (design spec §4).

## Options considered
1. **HTTP fetch (undici) + cheerio parsing**: fast and cheap; doesn't run JavaScript.
2. **Headless browser (Playwright)**: sees JS-rendered content; ~10x cost and heavier ops.
3. **Third-party crawl API**: no ops; per-page cost and data leaves our control.

## Decision
undici + cheerio + robots-parser, with our SSRF guard (block private/loopback/link-local/metadata ranges, re-check after every redirect and at connect time to stop DNS rebinding), timeouts, response-size caps, polite concurrency, named user agent.

## Why
WordPress sites are server-rendered, so raw HTML is accurate; cost stays near zero.

## Consequences
JS-only sites may be under-scored; revisit with headless rendering for paid scans and future headless/React connectors.
