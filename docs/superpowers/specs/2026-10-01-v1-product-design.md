# v1 Product Design: AI SEO/AEO/GEO platform with one-click push to WordPress

- **Date:** 2026-10-01
- **Status:** Approved by owner (2026-10-01)
- **What v1 is:** `docs/REQUIREMENTS.md` (scope, roles, acceptance criteria, plans). This document is **how** it works.
- **Next:** architecture step (`docs/ARCHITECTURE.md`, ADRs, `docs/SECURITY.md` threat model), then implementation plans per sub-project.

## 1. Approach

Next.js app + managed Postgres + a separate Node worker. Next.js is the React framework: all UI is React components; Next.js adds server rendering (needed so the marketing site and public scan page are readable by search engines and AI crawlers), API routes, and routing. Chosen over a Vite SPA + standalone API, which means more plumbing and no SSR for SEO-critical public pages, and over Firebase, which fits this relational data and long-running crawls poorly. Providers were decided in the architecture step: see `docs/ARCHITECTURE.md` and ADRs 0001–0012 (Supabase Postgres + Auth, Drizzle, pg-boss, Railway worker, Google Cloud KMS, Sentry, Resend; Stripe at launch).

## 2. Components

| Component | Responsibility | Interfaces |
|---|---|---|
| Web app (Next.js) | Dashboard, marketing site, public scan page, API for UI and plugin | DB, job queue |
| Database (Postgres) | Workspaces, members, projects, environments, scans, pages, issues, recommendations, change sets, change history, plans, usage, audit log | Web app, worker |
| Job queue (Postgres-based) | Crawl, rescan, AI, push, rollback, verify, sync jobs; retries with back-off | Web app enqueues; worker consumes |
| Worker (Node) | Runs jobs; hosts crawler, scoring engine, AI layer, push dispatcher, scheduler | DB, sites, Google APIs, AI providers |
| Crawler | Polite fetching (robots.txt, rate limits, named UA, SSRF guard, timeouts, size caps); extracts page facts | Called by worker |
| Scoring engine | Pure function: page facts + scoring config version → scores + issues. No I/O | Called by worker; unit-tested on HTML snapshots |
| AI layer | One interface over OpenRouter/Anthropic/OpenAI/Google; picks platform or workspace key; quotas; content-hash cache; Zod validation | Called by worker |
| Connector interface | `readState`, `applyChange`, `rollbackChange`, `verify`, `capabilities` | Implemented by WordPress connector in v1 |
| WordPress plugin (PHP) | Connect flow; signed REST API; fixed operation set; SEO-plugin adapters + safe mode; old-value table; per-page changes panel with revert; editor/builder detection; publish notifications; cache purge; revert-all before uninstall | App API |
| Plans and billing | Entitlements + access codes (now); Stripe Checkout, Customer Portal, webhooks → entitlements (from launch) | Web app |
| Google integration | Search Console OAuth + sync; PageSpeed API | Worker |

Adding Shopify or a headless connector later means implementing the connector interface; nothing else changes.

### Sub-projects (each gets its own implementation plan)
1. Foundation: app shell, auth, workspaces, roles, plans/limits, billing.
2. Crawler + scoring engine + public scan.
3. WordPress plugin + connect flow + connector.
4. Change sets: push, verify, promote, rollback, approvals.
5. AI layer + Business Profile + recommendations + new content inbox.
6. Scheduler, alerts, history, Search Console.

## 3. Data flow

### Connect
- **Primary (redirect):** plugin "Connect" → app (login if needed) → user picks "new project (Production)" or "Staging/Dev of existing project" (suggested from URL) → Approve → redirect back with authorization code → plugin exchanges code (with `state` + PKCE) for its environment key pair.
- **Fallback:** app shows one-time code (15 min) → pasted into plugin → same exchange.
- App checks the site URL matches the environment and, for non-production, the allowed-domain/host rule (see REQUIREMENTS task 3).
- All later traffic: HMAC-SHA256 over method + path + body + timestamp + nonce; 5-minute window; nonces remembered to reject replays.

### Scan
1. Trigger: user, scheduler, or plugin publish notification (single page).
2. Crawler: sitemap first, then links, up to plan page limit. Plugin supplies state: active SEO plugin, editor/builder per page, current values of changeable fields.
3. Scoring engine → per-page and site scores + issues (with scoring version).
4. Diff vs previous scan → alerts (skipped if scan incomplete or scoring version changed).

### Recommend (paid plans, connected sites only)
- Rule-based fix templates for every issue (all plans).
- AI writes values from compact page facts + cached Business Profile; batched (e.g. 20 pages of meta per call); cached by content hash; output Zod-validated; credits metered; tokens logged.

### Push, verify, promote, rollback
1. Fixes → change set (target environment). Production + project rule → awaits Admin approval.
2. Worker sends operations to plugin; plugin writes old value to its local table, applies new value (into Yoast/Rank Math/AIOSEO if present, else its own output), returns per-change status.
3. Worker re-fetches page to verify; on mismatch plugin purges known caches and worker re-checks; persistent mismatch → "applied, not visible yet".
4. Promote: re-apply a staging change set to production (new change set, linked to the original).
5. Rollback: restore stored old values (one change, whole set, or a page). Plugin compares current value with the value it set; if edited since, the user is asked before overwriting.
   - **From the app (primary):** full diffs, history, role rules.
   - **From WordPress (safety net):** per-page "[App] changes" panel in the editor sidebar (Revert per change; users who can edit that post) and "Revert all" on the plugin settings page (administrators). Each WordPress-side rollback is reported to the app (queued if disconnected), so the app history stays the source of truth.

### Change history ownership
- App DB = source of truth (who, when, set, old/new, environment, approval, verification).
- Plugin table = local copy of old values for resilience (rollback while disconnected, after cancellation, and "Revert all" before uninstall). Stores field names and values only, never credentials.

## 4. Security and trust model

Full threat model and pre-launch checklist go in `docs/SECURITY.md`. Design-level rules:

1. **Connection = remote control.** Per-environment keys; signed, timestamped, nonce-checked requests; plugin accepts only the fixed operation set (no arbitrary PHP/SQL/files); every value validated and sanitized in the plugin; schema must be valid JSON-LD; redirects on-site unless Admin allows external; disconnect revokes on both sides.
2. **Secrets:** user AI keys and Google tokens encrypted per row with a key held outside the DB; write-only (masked in UI); decrypted only in the worker for the call.
3. **Isolation:** every query scoped by workspace and role on the server; Postgres row-level security as a second layer; roles (incl. production approval) enforced server-side.
4. **Crawler (SSRF):** block private/internal/metadata IPs including via redirects and DNS rebinding; timeouts; size caps; robots.txt; named UA; public scans need Turnstile + rate limits.
5. **Prompt injection:** page content is untrusted; AI output is data only, schema-validated, never executed; nothing reaches a live site without a human push.
6. **Billing:** limits enforced server-side from the active entitlement (access codes now; verified Stripe webhook state from launch).
7. **Audit log** of security-relevant actions.

## 5. Scoring and AI cost control

### Scores
Each of SEO, AEO, GEO is 0–100, the sum of weighted checks. Every point is traceable to a check the user can open. Weights, severities, and fix templates live in a versioned scoring config (not code). Each scan stores the config version; version changes are marked on charts and suppress drop alerts.

Check families:
- **SEO:** indexability (status, noindex, canonical, sitemap), title/meta/H1/heading structure, images and alt text, internal and broken links, duplicates, Core Web Vitals (PageSpeed API), mobile.
- **AEO:** question-style headings, concise answer-first paragraphs, FAQ/HowTo structure, schema coverage for page type, readability/structure.
- **GEO:** AI crawler access (GPTBot, ClaudeBot, PerplexityBot, Google-Extended), `llms.txt`, entity clarity (Organization/LocalBusiness schema, consistent NAP, `sameAs`), author/expertise signals, citable facts (stats, sources, dates), freshness.
- Unproven signals are labelled **emerging** and weighted lightly.

The exact check list and starting weights are defined in the scoring engine's own design/plan.

### AI cost control
1. Rules detect; AI only writes values.
2. Compact inputs: page facts + Business Profile, never raw HTML.
3. Batching with structured output.
4. Content-hash cache; unchanged pages never re-charged.
5. Model tiers: cheap model for bulk (meta, alt text); stronger model for Business Profile and FAQ writing, or the user's own key.
6. AI credits per plan (1 credit ≈ one page's suggestions); token usage logged per call to measure real cost before pricing.
7. Vision alt text metered separately, on request only.
8. Free-tier keys for development only.

## 6. Plans and limits
Plans are DB rows (limits + feature flags), enforced server-side on every action through the workspace's active **entitlement** (source: access code or manual now; Stripe from launch). Platform admins create access codes in the admin area so testers experience the real tier flow without paying. Details: REQUIREMENTS tasks 13–14, ADR-0008.

## 7. Screens (content, not layout; layouts come from `/impeccable shape`)

1. **Public scan:** URL + captcha → progress → three scores, top 5 issues in plain language, blurred "+N more" teaser, sign-up and upgrade CTAs.
2. **Workspace home:** project cards (domain, 3 scores with deltas, environment badges with connection status, last scan, open alerts); cross-project alerts feed; plan usage; "+ New project".
3. **Project overview:** environment switcher; score history with push and scoring-version markers; "top fixes by impact" (points to gain); issue counts by severity; Search Console panel (28-day vs previous, top queries/pages); last/next scan, "Scan now", pending approvals.
4. **Issues:** table (issue, score, severity, pages, points to gain, status); filters; expandable "why it matters / how it's fixed / affected pages"; bulk "Generate fixes", "Add to change set", "Ignore (reason)".
5. **Page detail:** URL, page type, editor/builder, SEO plugin, last crawl; per-check results; current vs suggested values per changeable field (editable); content suggestions with **Copy** + disabled **"Auto-apply — coming soon (Gutenberg & Classic)"**; page change history.
6. **Change sets:** list with status (draft → awaiting approval → applying → applied → verified / failed / rolled back); detail with before/after diffs and per-change verification; submit, approve/reject with comment, apply, promote, roll back (set or single), edited-since warning.
7. **New content inbox:** published/updated posts with ready suggestions; accept all / edit / dismiss → change set.
8. **Business Profile:** fields with source pages (paid) or manual (free).
9. **Settings:** members and roles; connections (status, plugin version, disconnect, code fallback); AI (platform vs own key per provider, masked, model choice, monthly credit usage); integrations (Search Console, PageSpeed); project rules (approval, scan schedule, ignored URL patterns); billing (Stripe portal); audit log; notification preferences.

UI tone: calm and uncluttered for long sessions (references: Semrush, WP Engine). English, translation-ready.

## 8. Errors and reliability

| Failure | Behavior |
|---|---|
| Site down/slow during scan | Retry with back-off; partial scan marked incomplete; no drop alerts |
| Plugin unreachable during push | Change set retries up to 24h, then failed with reason; per-change status, never silently half-applied |
| Verification mismatch | Plugin purges known caches; re-check; then "applied, not visible yet — clear your CDN cache" |
| AI provider error / invalid output | Retry once, then next provider/model; invalid output discarded; no credit charged |
| User's own key fails | Clear error; never silently falls back to platform key |
| Missed Stripe webhook | Daily reconciliation with Stripe |
| Plugin/app version mismatch | Plugin reports version; app never sends unsupported operations; prompts update |

## 9. Testing
- **Scoring engine:** unit tests on stored HTML snapshots per check.
- **Crawler:** local fixture site, including SSRF and redirect attack cases.
- **Plugin:** PHPUnit + wp-env in CI against Yoast, Rank Math, AIOSEO, and no SEO plugin; apply, verify, rollback, edited-since cases.
- **End to end (Playwright):** connect → scan → fix → push to staging → promote → rollback against a local WordPress.
- **Permissions:** role matrix tests; cross-workspace access must fail.
- **AI:** recorded evaluation set of sample pages to compare models on quality and cost.

## 10. Plugin distribution
- v1: download from the dashboard; self-hosted updates (e.g. Plugin Update Checker).
- Built to wordpress.org guidelines from day one; submitted 4–6 weeks before public launch (see REQUIREMENTS launch checklist).
