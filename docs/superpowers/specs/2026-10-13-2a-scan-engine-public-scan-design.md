# 2A: Scan Engine and Public Scan — Design

- **Date:** 2026-10-13
- **Status:** Approved in brainstorming (owner, 2026-10-13); awaiting owner review of this document
- **Part of:** sub-project 2 (crawler + scoring engine + public scan), v1 spec §2, §5, §7.1. Sub-project 2 is split: **2A** (this document) = crawler, scoring engine, public scan end to end. **2B** (next) = projects added by URL, project scans up to the plan's page limit, history, issues and page-detail screens, retention of scan detail.
- **Requirements covered:** REQUIREMENTS task 2 (public light scan) in full; the scoring parts of task 4 (versioned checks, traceable scores, "emerging" signals). Not covered here: anything that needs a project, the plugin, AI, Core Web Vitals, or alerts.

## 1. Owner decisions (2026-10-13)

1. **Scope:** engine + public scan first (2A); project scans in 2B.
2. **Check list from research**, each check tagged by evidence tier (§5). Research summary in §5.4.
3. **Blocking AI training bots costs nothing.** GPTBot, ClaudeBot, Google-Extended, Applebot-Extended, CCBot blocked in robots.txt is shown as a neutral info line. Only blocking AI **search** bots (OAI-SearchBot, Claude-SearchBot, PerplexityBot) costs GEO points.
4. **Scoring rules live in code**: one versioned, typed rules file (`rules-v1`). The owner changes grading globally, rarely, through a normal code change with tests. No admin editor in v1. Clients never see or change rules.
5. **Public scans run in the background worker** (pg-boss), never inside a web request.
6. **Public scan results:** private unguessable link (`/scan/<uuid>`), `noindex`, kept 30 days. A scan of the same origin within the last hour reuses the recent result.
7. **Scores are labelled "readiness"** (SEO readiness, AEO readiness, GEO readiness): what the site controls, not a ranking or citation prediction.
8. **Calibration before testers:** ~20 known sites plus the owner's site, compared against a free Semrush or Ahrefs audit; weights tuned in the rules file until results hold up (§9).

## 2. Components

Follows ADR-0015 (feature folders) and ADR-0016 (scale rules).

| Unit | Location | Does | Depends on |
|---|---|---|---|
| Crawler | `packages/crawler` (new package) | Safe fetching, robots.txt, page selection, HTML → **facts**. I/O only; knows nothing about scores. | undici, cheerio, robots-parser (ADR-0010) |
| Scoring engine | `packages/core/src/scoring/` | Pure function `score(siteFacts, pageFacts[], rules) → ScanResult`. No I/O. | facts types (exported by core) |
| Rules v1 | `packages/core/src/scoring/rules-v1/` (one file per family) | Every check: id, family, tier, weight, severity, applicability, evaluator, "why it matters", fix text. | — |
| Public scans data | `packages/db/src/public-scans/` | `public_scans` table and services (create, reuse lookup, progress, finish, fail, read, purge, sweep). | db client |
| Worker jobs | `apps/worker/src/jobs/public-scan.ts`, `public-scan-maintenance.ts` | Run crawl → score → store with progress; daily purge; stuck-scan sweep. | crawler, core, db |
| Web | `apps/web/src/app/scan/` (`page.tsx`, `actions.ts`, `[id]/page.tsx`), `app/api/public-scans/[id]/route.ts`, `app/bot/page.tsx` | Form with Turnstile, server action (validate, rate-limit, reuse, enqueue), results page with polling, status endpoint, bot info page. | db, core, Turnstile |

**Facts are the contract between crawler and engine.** The facts types live in `packages/core/src/scoring/facts.ts` so the engine never imports the crawler; the crawler imports the types from core. This lets the engine be tested on hand-written facts and on facts extracted from stored HTML fixtures.

### 2.1 Facts (shape, not exhaustive)

- **SiteFacts:** `origin`, `https` (final origin is https), `robots` (fetched? per-agent allow/deny for `/` and the scanned paths, for: our bot, Googlebot, OAI-SearchBot, Claude-SearchBot, PerplexityBot, GPTBot, ClaudeBot, Google-Extended, Applebot-Extended, CCBot), `sitemap` (found? URL count, source: robots or `/sitemap.xml`), `llmsTxt` (present?), `pagesFound`, `pagesFetched`.
- **PageFacts:** `url`, `finalUrl`, `status`, `contentType`, `robotsMeta` / `xRobotsTag` (noindex?), `canonical`, `inSitemap`, `lang`, `viewport`, `title`, `metaDescription`, `headings` (level + text, in order), `wordCount` (main text: body minus nav/header/footer/script/style), `firstParagraphs` (first 3 after H1, with word counts), `questionHeadings`, `lists`/`tables` counts, `images` (count, with non-empty alt), `internalLinks` (normalized, with status when fetched), `outboundLinks` count, `jsonLd` (parsed types; parse errors), `dates` (published/modified from JSON-LD, `<time>`, meta), `author` (JSON-LD author, `rel=author`, byline meta), `facts` (counts of numeric statistics, percentages, quotations), `contentHash`.

Facts store short strings only (titles, headings, first-paragraph excerpts capped at 300 chars). No raw HTML is kept anywhere.

## 3. Crawler

- **SSRF guard (ADR-0010, SECURITY.md):** resolve DNS ourselves; refuse loopback, private (RFC 1918), CGNAT, link-local (incl. `169.254.169.254`), multicast, unspecified, IPv6 ULA/link-local, IPv4-mapped IPv6 forms; connect to the **checked IP** (pinned lookup) so a second DNS answer can't swap it (rebinding); re-check on every redirect hop; ports 80 and 443 only; `http`/`https` only; no userinfo in URLs.
- **Limits:** 10 s per request (connect + total), 2 MB response cap (stream aborted beyond), HTML only (`text/html`, `application/xhtml+xml`), max 5 redirects, per-host concurrency 2, ≥250 ms between requests to the same host, 25 s total crawl budget per public scan (pages not fetched in time make the result "partial"), so a public scan returns in under ~30 s (REQUIREMENTS non-functional).
- **User agent:** `SVPBot/1.0 (+https://<app-origin>/bot)`. Named product string replaced when the product name is decided.
- **robots.txt:** fetched once per scan; our bot obeys rules for `SVPBot` (falling back to `*`). If the homepage itself is disallowed for us, the scan stops with a clear message.
- **Page selection (cap N: 10 for public scans):** homepage (after redirects) → same-site links from the homepage, `<nav>`/`<header>` links first, then other links in document order → URLs from the sitemap to fill remaining slots. Same site = same host, with `www.` and the apex treated as one. URLs normalized (lowercase host, no fragment, trailing slash preserved as found); query-string URLs and non-HTML extensions skipped; duplicates removed.
- **Internal link status:** only links among fetched pages, plus HEAD/GET of up to 20 additional internal link targets from the homepage, are checked. Broken = 4xx/5xx/unreachable.
- **Progress callback:** `onProgress({ found, done })` after each page.

## 4. Scoring

### 4.1 Model

- Each check evaluates to `pass` (1), `partial` (0–1, e.g. 7 of 10 images with alt = 0.7), `fail` (0), or `na` (not applicable; excluded from the denominator). Every result records **what was found** (e.g. "Title is 82 characters") so each point is traceable.
- **Page score per family** = Σ(weight × value) ÷ Σ(weight of applicable checks) × 100, rounded.
- **Site score per family** = 30% site-level checks of that family + 70% mean page score. When a family has no site-level checks (AEO), site score = mean page score.
- **Blockers:** a page that is not indexable (status ≠ 200, `noindex`, or disallowed for Googlebot) scores **0 in all three families** and produces one issue that explains why; its other checks are not evaluated. The user sees the cause, not 20 consequences.
- **Info lines** (`weight: 0`, tier `info`): shown, never scored.
- **Issues:** one per failing/partial check, aggregated across pages: `checkId`, `family`, `severity` (critical / warning / notice), affected pages, **points to gain** = weight × (1 − value) summed over pages, normalized to the family's score scale. Sorted by points to gain; ties by severity. Issues also carry their check's evidence tier (shown as an "Emerging" tag) and a `blocker` flag: a blocker's points to gain add up all three families, so the report says "Affects all three scores" instead of naming one.
- **Scoring version** (`"v1"`) is stored with every result.

### 4.2 Weights by evidence tier

| Tier | Meaning | Weight range |
|---|---|---|
| established | Documented by Google, Bing, or the AI platforms themselves | 2–10 |
| likely | Good evidence: peer-reviewed study or an official platform statement, not documentation | 2–5 |
| emerging | Plausible, unproven; labelled "emerging" in the UI | ≤ 1 |
| info | Shown for context, never scored | 0 |

## 5. Rules v1 (starting values; tuned in calibration)

S = site-level, P = per page. Severity: C = critical, W = warning, N = notice.

### 5.1 SEO readiness

| Id | Scope | Check | Tier | Weight | Sev |
|---|---|---|---|---|---|
| `seo.status_ok` | P | Responds 200 (blocker) | established | blocker | C |
| `seo.indexable` | P | No `noindex` (meta or X-Robots-Tag) (blocker) | established | blocker | C |
| `seo.googlebot_allowed` | P | robots.txt allows Googlebot (blocker) | established | blocker | C |
| `seo.https` | S | Final origin is HTTPS | established | 6 | C |
| `seo.sitemap` | S | XML sitemap found (robots.txt or `/sitemap.xml`) | established | 4 | W |
| `seo.canonical` | P | Canonical present, absolute, same site, points to self or an indexable page | established | 5 | W |
| `seo.in_sitemap` | P | Page listed in sitemap (na without sitemap) | established | 3 | N |
| `seo.title_present` | P | Non-empty `<title>` | established | 8 | C |
| `seo.title_length` | P | Title 15–65 chars (partial outside) | established | 3 | N |
| `seo.title_unique` | P | Title unique among scanned pages (na when only one page was scanned) | established | 4 | W |
| `seo.meta_description` | P | Present and 50–160 chars (partial if present, wrong length) | likely | 4 | W |
| `seo.h1_single` | P | Exactly one H1 (partial if several) | established | 5 | W |
| `seo.heading_order` | P | No skipped heading levels | established | 2 | N |
| `seo.lang` | P | `<html lang>` set | established | 3 | N |
| `seo.viewport` | P | Mobile viewport meta | established | 5 | W |
| `seo.internal_links_ok` | P | No broken internal links among those checked (partial by share) | established | 5 | W |
| `seo.image_alt` | P | Images have alt text (partial by share; na without images) | established | 4 | W |

### 5.2 AEO readiness

| Id | Scope | Check | Tier | Weight | Sev |
|---|---|---|---|---|---|
| `aeo.content_in_html` | P | ≥150 words of main text in raw HTML (no JavaScript needed) | established | 10 | C |
| `aeo.question_headings` | P | At least one question-style heading (na on pages under 300 words) | likely | 4 | N |
| `aeo.answer_first` | P | A paragraph ≤60 words directly after the H1 or a question heading | likely | 5 | W |
| `aeo.structured_lists` | P | Lists or tables used (na under 300 words) | likely | 2 | N |
| `aeo.schema_page_type` | P | Valid JSON-LD with a meaningful type (Article/BlogPosting, Product, LocalBusiness/Organization, BreadcrumbList, Service, WebPage subtypes); parse errors fail | likely | 4 | W |
| `aeo.faq_markup` | P | FAQPage markup on pages with question headings (na otherwise) | emerging | 1 | N |

### 5.3 GEO readiness

| Id | Scope | Check | Tier | Weight | Sev |
|---|---|---|---|---|---|
| `geo.ai_search_bots` | S | robots.txt allows OAI-SearchBot, Claude-SearchBot, PerplexityBot (partial by share) | established | 10 | C |
| `geo.organization_schema` | S | Homepage has Organization/LocalBusiness JSON-LD with name, url, and ≥1 `sameAs` (partial without `sameAs`) | likely | 5 | W |
| `geo.llms_txt` | S | `/llms.txt` present | info | 0 | — |
| `geo.training_bots` | S | Which AI training bots robots.txt blocks (GPTBot, ClaudeBot, Google-Extended, Applebot-Extended, CCBot) | info | 0 | — |
| `geo.text_in_html` | P | Same signal as `aeo.content_in_html` for AI crawlers, which don't run JavaScript | established | 8 | C |
| `geo.citable_facts` | P | Numbers, statistics, or quotations present (na under 300 words) | likely | 5 | W |
| `geo.outbound_citations` | P | ≥1 link to an external source (na under 300 words) | likely | 4 | N |
| `geo.freshness` | P | Visible or structured publish/modified date (na on the homepage) | likely | 3 | N |
| `geo.author` | P | Author identified (na on the homepage and on non-article pages) | likely | 3 | N |

Page type for applicability ("article" vs other) comes from JSON-LD type, `og:type=article`, or a `<time>` + byline pattern; otherwise "other".

### 5.4 Research basis (2026-10-12/13)

- Google: AI Overviews and AI Mode use normal SEO eligibility (crawlable, indexable, snippet-eligible); no special markup required. [SEJ on Google's guidance](https://www.searchenginejournal.com/googles-official-advice-on-optimizing-for-ai-overviews-ai-mode/547341/)
- AI search vs training crawlers are separate; blocking search bots removes citations, blocking training bots doesn't. [overview](https://www.anagram.ai/blog/ai-crawlers-explained-gptbot-claudebot-perplexitybot-and-how-to-let-them-in-2026), [Cloudflare-network data](https://technologychecker.io/blog/robots-txt-ai-crawlers-blocking-report)
- Major AI crawlers don't execute JavaScript (Googlebot does). [Vercel](https://vercel.com/blog/the-rise-of-the-ai-crawler)
- GEO paper (KDD 2024): statistics, quotations, cited sources raise generative-engine visibility ~30–40%. [summary](https://ranqo.ai/blog/generative-engine-optimization-statistics)
- Bing: schema helps its LLMs; disputed for other engines. [Search Engine Land](https://searchengineland.com/microsoft-bing-copilot-use-schema-for-its-llms-453455), [counter-evidence thread](https://www.webmasterworld.com/gpt/5133290.htm)
- `llms.txt`: Google Search ignores it (June 2026); almost no bot requests. [summary](https://securityboulevard.com/2026/10/llms-txt-is-the-meta-keywords-of-2026/), [usage data](https://aisaasradar.com/article/llms-txt-adoption-data-2026)
- FAQ rich results retired by Google (May 2026); HowTo in 2023. [summary](https://inblog.ai/blog/google-faq-schema-rich-result-deprecation)
- Limits of on-page scoring: top-ranked pages and third-party mentions drive most AI citations; our scores measure on-site readiness only. Many published statistics are vendor-reported.

## 6. Public scan flow

1. **`/scan`** (public, server-rendered): URL field + Turnstile widget. Signed-in users don't see Turnstile; they are rate-limited by account instead.
2. **Server action `startPublicScan`** (in order):
   1. Turnstile token verified server-side (`siteverify`) when signed out.
   2. URL validated with Zod and normalized to an origin: `http`/`https`, no userinfo, default ports only, max 253-char host, an IP literal is refused, a scheme is added if missing (`https://`).
   3. Rate limit (existing `rate_limits`): 5/hour per IP hash when signed out; 20/hour per user when signed in.
   4. Reuse: a `done` scan of the same origin with the same scoring version created < 1 hour ago → redirect to it (does not count against the limit).
   5. Insert `public_scans` row (`queued`), enqueue `public-scan` job `{ scanId }`, redirect to `/scan/<id>`.
3. **Worker job:** `running` → crawl with progress (`pages_total`, `pages_done`) → score → `done` with result; or `failed` with an error code. Retry once on infrastructure errors (not on site errors).
4. **`/scan/[id]`** (server-rendered, `noindex`, `Referrer-Policy: no-referrer`): queued/running → progress view that polls `GET /api/public-scans/<id>` every 1.5 s (status + counts only) and refreshes when done; done → results; failed → message + "Try again".
5. **What the results show:** three readiness scores (Score Band, number + word), pages scanned (and "partial" when fewer than found), top issues with "why it matters" and "how to fix", info lines (training bots, `llms.txt`). **Signed out:** top 5 issues + "+N more issues: sign up free to see them all". The server sends only those 5 issues to the browser; the rest are never rendered. **Signed in:** all issues. "Add as a project" arrives in 2B.
6. **Unknown or expired id** → 404.

### 6.1 Error codes → messages

| Code | Message |
|---|---|
| `unreachable` | We couldn't reach this site. Check the address and try again. |
| `blocked_address` | That address can't be scanned. |
| `robots_disallowed` | This site asks crawlers not to visit, so we didn't scan it. |
| `not_html` | That address doesn't return a web page. |
| `timeout` | The site took too long to respond. |
| `internal` | Something went wrong on our side. Try again in a minute. |

## 7. Data

`public_scans` (new; not tenant data, no `workspace_id`):

| Column | Type | Notes |
|---|---|---|
| `id` | uuid pk | random; the capability in the URL |
| `origin` | text | normalized origin |
| `ip_hash` | text null | hashed like rate-limit keys; never the raw IP |
| `user_id` | uuid null → auth.users, on delete set null | signed-in requester |
| `status` | enum `queued` / `running` / `done` / `failed` | |
| `pages_total`, `pages_done` | int | progress |
| `scoring_version` | text | |
| `result` | jsonb null | `ScanResult`: site + page scores, check results with findings, issues; compact facts excerpts only |
| `error` | text null | error code |
| `created_at`, `started_at`, `finished_at` | timestamptz | |

- Indexes: `(origin, created_at desc)` for reuse; `(created_at)` for purge; `(user_id)` (FK set-null rule, ADR-0016); `(status, created_at)` for the sweep (stuck scans are found by creation time).
- **RLS on, no policies**: unreadable through the Supabase REST API. All reads via `@svp/db` services, by id.
- **Retention:** daily worker cron deletes rows older than 30 days. Sweep every 5 minutes marks `queued`/`running` rows older than 3 minutes as `failed` (`internal`).
- `packages/db/src/indexes.test.ts`: `public_scans` is registered as non-tenant; FK index rule applies.
- ARCHITECTURE.md data model entry for `public_scans` is updated to these columns.

## 8. Security

- SSRF guard as in §3, with dedicated tests (below). The crawler runs only in the worker.
- Page content is untrusted: stored as short strings, rendered by React (escaped), never as HTML; no `dangerouslySetInnerHTML`.
- Turnstile verified server-side; secret key server-only (`TURNSTILE_SECRET_KEY`); site key public (`NEXT_PUBLIC_TURNSTILE_SITE_KEY`); CSP extended for `challenges.cloudflare.com` (script + frame).
- Rate limits per IP hash and per user (ADR-0011). Reuse window reduces load from repeat scans.
- Result pages: `noindex`, `no-referrer`; ids are UUIDv4.
- Honest bot identity: user agent + `/bot` page explaining what we fetch, how often, and how to block us (`User-agent: SVPBot`).
- `/security-review` runs before merge; focus: SSRF, Turnstile, rate limits, result access.

## 9. Testing and calibration

- **Engine:** unit tests per check on hand-written facts; extraction tests on stored HTML fixtures (`packages/crawler/test/fixtures/`); one full fixture site with an expected `ScanResult` snapshot.
- **Crawler:** local fixture HTTP server: page selection, robots rules (ours and AI bots), sitemap discovery, redirects, size cap, timeout, non-HTML. **SSRF cases:** `127.0.0.1`, `localhost`, `[::1]`, `10.x`, `169.254.169.254`, IPv4-mapped IPv6, decimal/octal IP forms, a hostname resolving to a private IP, a redirect to a private IP, DNS answer changing between check and connect.
- **Database:** service tests (create, reuse window, progress, finish, purge, sweep).
- **End to end (Playwright):** public scan of the local fixture site with Turnstile test keys and the worker running (locally and in CI): progress → results → top 5 issues → sign-in shows all; axe clean.
- **Calibration (manual, before testers):** run on ~20 real sites (strong: well-run brand and documentation sites; weak: a few neglected small-business sites; plus the owner's site). Check that scores order them sensibly and that every flagged issue is real (spot-check 3 per site). Compare our SEO issues on the owner's site with a free Semrush or Ahrefs audit. Adjust weights/thresholds in `rules-v1` (still v1 until testers exist). Record results in `docs/scoring/calibration-v1.md`.

## 10. Screens

`/scan` and `/scan/[id]` (progress, results signed out / signed in, failed) and `/bot` are shaped with `/impeccable shape` before they are built (CLAUDE.md), in the Inspection Report world of DESIGN.md. Content, not layout, is fixed here (§6).

## 11. Setup

- Cloudflare account + Turnstile widget (SETUP.md §6) before testers. Local and CI use Cloudflare's published test keys (always-pass), so no account is needed to build.
- Worker deploy to Railway stays at the tester stage (SETUP.md §11).

## 12. Out of scope (2A)

Projects, connected-site scans, plugin data, scan history and charts, alerts, Core Web Vitals (PageSpeed), AI recommendations, headless rendering, "Add as a project" (2B), admin editor for rules.
