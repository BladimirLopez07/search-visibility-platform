# Requirements: WP Dashboard (working name)

> Source: `docs/IDEA.md` (the original idea) + brainstorming session on 2026-09-30 / 2026-10-01. Design details: `docs/superpowers/specs/2026-10-01-v1-product-design.md`. Update this file when scope changes; it is the source of truth for what v1 is.

## Problem and goal
Website owners, agencies, and in-house dev teams can find out what's wrong with a site's SEO using tools like Semrush, but those tools stop at the report: someone still has to fix every title, schema block, and robots rule by hand, and almost no tool measures readiness for answer engines (AEO) and AI search (GEO). This product scans a site, scores it on SEO, AEO, and GEO with transparent checks, writes the fixes with AI based on what the business actually is, and **pushes those fixes to the site with one click**, safely (staging first, approvals, verification, rollback). v1 targets WordPress. It is a public subscription SaaS, built production-ready, tested first on the owner's personal site and sample sites (not certa-pro).

## Users and roles
Every account is a **workspace** (a company or agency). Roles are checked on the server.

| Role | Who they are | What they need to do |
|---|---|---|
| Owner | Person who created the workspace | Everything, plus billing and deleting the workspace |
| Admin | Agency lead / tech lead | Manage projects, environments, connections, members; approve production pushes |
| Editor | SEO specialist / developer | Run scans, generate fixes, build change sets, apply to non-production environments |
| Viewer | Client or stakeholder | Read-only access to scores, issues, history (free seats, unlimited) |
| Anonymous visitor | Prospect on the marketing site | Run a light public scan of any URL |

## Core tasks (v1)

### 1. Sign up and create a workspace
- **Who:** anyone
- **Flow:** sign up / sign in with an emailed 6-digit code (passwordless) or Google → workspace created on the Free plan → add first site → pricing page → choose a tier → **redeem an access code** (testing phase) or pay via Stripe Checkout (from launch).
- **Acceptance criteria:**
  - [ ] Sign-in, sign-out, and MFA (authenticator app) work through Supabase Auth; sessions in httpOnly cookies; code sending and verification are rate-limited.
  - [ ] A new workspace starts on Free with Free limits enforced on the server.
  - [ ] Redeeming a valid access code activates its plan immediately; the pricing page, limits, locked features, and upgrade prompts behave exactly as they will with paid plans.
  - [ ] From launch: upgrading through Stripe Checkout unlocks the plan's limits within a minute of the webhook.

### 2. Run a public (light) scan
- **Who:** anonymous visitor or any logged-in user
- **Flow:** enter URL → captcha → up to ~10 pages crawled → rule-based SEO/AEO/GEO scores + top 5 issues → sign-up prompt.
- **Acceptance criteria:**
  - [ ] No AI is used; raw HTML only (no headless rendering).
  - [ ] Rate-limited per IP and per account; Cloudflare Turnstile required when logged out.
  - [ ] Crawler respects robots.txt and refuses private/internal addresses (SSRF protection).
  - [ ] Results live at a private, unguessable link (not indexed by search engines), kept 30 days; a repeat scan of the same site within an hour reuses the recent result. Signed out: three scores and the top 5 issues; signed in: all issues.
  - [ ] Scores are labelled as **readiness** (what the site controls), never as a ranking or citation prediction.

### 3. Connect a WordPress site as an environment of a project
- **Who:** Owner/Admin
- **Flow (primary):** install plugin → click "Connect" in plugin → redirected to app → choose "new project (Production)" or "Staging/Dev of existing project" → Approve → redirected back, connected.
- **Flow (fallback):** "Connect with a code" — app shows a one-time code (15 min) that is pasted into the plugin.
- **Acceptance criteria:**
  - [ ] Redirect flow uses authorization code + `state` + PKCE; no secret appears in any URL.
  - [ ] Each environment gets its own key pair; all later requests are HMAC-signed with timestamp + nonce (5-minute window, replay rejected).
  - [ ] A project = one live domain, with up to the plan's number of environments (Production, Staging, Dev) included.
  - [ ] A non-production environment must be a subdomain of the project's domain or on a known staging host (WP Engine `*.wpengine.com`/`*.wpenginepowered.com`, Kinsta, Flywheel, Pantheon, Cloudways, `*.local`, `localhost`); otherwise it needs its own project.
  - [ ] Disconnecting from either side revokes keys immediately.

### 4. Scan a connected site and see scores
- **Who:** Editor+ (manual), scheduler (automatic, paid plans)
- **Flow:** crawl (sitemap first, then links, up to plan page limit) + plugin reports state (SEO plugin, editor/builder per page, current field values) → scoring engine → scores and issues → compare with previous scan → alerts.
- **Acceptance criteria:**
  - [ ] Site and per-page SEO, AEO, GEO scores (0–100), each traceable to individual weighted checks the user can open.
  - [ ] Check weights live in a versioned config; scans record the scoring version; a version change is marked on charts and never triggers a "score dropped" alert.
  - [ ] Unproven GEO signals (e.g. `llms.txt`) are labelled "emerging" and weighted lightly.
  - [ ] Blocking AI *training* bots (GPTBot, ClaudeBot, Google-Extended, etc.) costs no points and is shown as information; only blocking AI *search* bots (OAI-SearchBot, Claude-SearchBot, PerplexityBot) lowers GEO readiness.
  - [ ] A partial scan is marked incomplete and does not trigger drop alerts.
  - [ ] Score drops and new critical issues trigger email + in-app alerts.### 5. Business Profile
- **Who:** Owner/Admin/Editor
- **Flow:** paid plans: after first scan, one AI call drafts the profile from homepage/about/services pages → user reviews and edits. Free: filled in manually.
- **Acceptance criteria:**
  - [ ] Fields: industry, services/products, locations/service area, audience, tone, competitors, social/brand profiles.
  - [ ] Each auto-detected field shows the source page.
  - [ ] The saved profile is reused by every AI recommendation (not regenerated per call).

### 6. Get fixes (rule-based and AI)
- **Who:** Editor+
- **Flow:** every issue shows a rule-based fix template (all plans). Paid plans: "Generate fixes" → AI writes actual values (title, meta, FAQ answers, schema fields, alt text) → user edits/accepts.
- **Acceptance criteria:**
  - [ ] **AI is available only on paid plans and only for connected (owned) sites.**
  - [ ] AI receives extracted page facts + Business Profile, never raw HTML; calls are batched; results cached by content hash.
  - [ ] AI output is validated against a schema (Zod); invalid output is discarded and not charged.
  - [ ] Usage is metered in AI credits per plan per month; token usage is logged per call.
  - [ ] Recommendations are written in the site's language (detected or set in Business Profile).
  - [ ] Content suggestions (answer-first summaries, FAQ blocks, heading changes) show **Copy** and a disabled **"Auto-apply — coming soon (Gutenberg & Classic)"**.

### 7. Push fixes with change sets
- **Who:** Editor (non-production), Admin (production / approvals)
- **Flow:** select fixes → change set targeting an environment → (if project requires approval for production) Admin approves → worker sends to plugin → plugin stores old values, applies new → app re-fetches page to verify → promote staging → production with one click.
- **Pushable in v1:** SEO title, meta description, canonical, robots/noindex, Open Graph; JSON-LD schema (Organization, LocalBusiness, FAQ, Article, Product, Breadcrumb); `llms.txt`; robots.txt AI-crawler rules; image alt text; redirects (301).
- **Acceptance criteria:**
  - [ ] Writes into Yoast, Rank Math, or AIOSEO fields when present; otherwise the plugin outputs the tags itself.
  - [ ] **Safe mode:** the plugin detects all known SEO plugins (incl. unsupported ones such as SEOPress, The SEO Framework, Slim SEO, SmartCrawl, Squirrly, Jetpack SEO). If an unsupported one is active, metadata push is disabled with a clear message ("SEOPress detected: metadata push not supported yet"), so the site never gets duplicate titles/meta; non-conflicting operations (`llms.txt`, robots rules, alt text, redirects, and schema that doesn't duplicate theirs) stay available.
  - [ ] The plugin accepts only this fixed set of operations; every value is validated and sanitized; schema must be valid JSON-LD; redirects stay on-site unless an Admin allows external targets.
  - [ ] Each change reports its own status; nothing is half-applied silently. Unreachable plugin → retries up to 24h → failed with reason.
  - [ ] Verification re-fetches the page; on failure the plugin purges known caches (WP Rocket, W3TC, LiteSpeed, WP Engine, …) and re-checks, then shows "applied, not visible yet".

### 8. Roll back
- **Who:** in the app: Editor (non-production), Admin (production). In WordPress: any WordPress user who can edit that post (per-page), or a WordPress administrator (revert all).
- **Flow:** **App (primary):** roll back one change, a whole change set, or everything on a page, with diffs and history. **WordPress (safety net):** an "[App] changes" panel in the post/page editor sidebar listing what the app changed on that page, with Revert per change; and "Revert all changes made by [App]" on the plugin settings page (with confirmation), for emergencies and before uninstalling.
- **Acceptance criteria:**
  - [ ] App database holds the full change history (who, when, change set, old/new values, environment, approval, verification).
  - [ ] Plugin keeps a local table of old values for every field it changed, so rollback works even when disconnected or after cancellation.
  - [ ] If a field was edited in WordPress after the push, rollback warns and asks instead of overwriting.
  - [ ] Cancelled subscriptions keep applied changes; push stops; local rollback stays available.
  - [ ] The per-page WordPress panel shows each change (field, date, who pushed it) and is visible only to WordPress users who can edit that post.
  - [ ] Every rollback done in WordPress is reported back to the app, so the app history stays the source of truth ("Reverted in WordPress by <user>"). If disconnected, the plugin queues the report and sends it on reconnect.

### 9. Ongoing value (retention)
- **Who:** paid plans
- **Acceptance criteria:**
  - [ ] Scheduled re-scans (frequency per plan) with regression alerts.
  - [ ] **New content assist:** plugin notifies the app on publish/update; the page is scanned and AI suggestions wait in a "New content" inbox.
  - [ ] **Progress history:** score history charts with push markers; Search Console trends.

### 10. Google Search Console
- **Who:** Owner/Admin, paid plans
- **Flow:** "Connect Google Search Console" (OAuth) → pick property → clicks, impressions, CTR, average position, top queries and pages synced.
- **Acceptance criteria:**
  - [ ] OAuth tokens encrypted at rest; disconnect revokes.
  - [ ] Core Web Vitals come from Google's PageSpeed API (all plans, within quota).

### 11. Team management
- **Who:** Owner/Admin
- **Acceptance criteria:**
  - [ ] Invite members with roles (Admin, Editor, Viewer; never Owner) by a one-time link valid 7 days for the invited email only; seats limited by plan and held by pending invites; Viewer seats free and unlimited on paid plans; Admin/Editor roles on Pro and Agency. Owners and Admins change roles and remove members; only an Owner can change an Owner; every workspace keeps an Owner. People in several workspaces switch between them.
  - [ ] Per-project setting "Production pushes require Admin approval".
  - [ ] Audit log of connects/disconnects, pushes, approvals, rollbacks, role and key changes.

### 12. Bring your own AI key
- **Who:** Owner/Admin, paid plans
- **Acceptance criteria:**
  - [ ] Keys for Anthropic, OpenAI, Google (and OpenRouter) can be added per workspace; stored encrypted; shown masked; never returned to the browser.
  - [ ] When a user key fails, the user sees a clear error; the app never silently falls back to the platform key.

### 13. Plans, entitlements, and billing
- **Acceptance criteria:**
  - [ ] Plans are database rows (limits + feature flags), editable without a deploy; enforced on the server.
  - [ ] **Entitlements:** every limit check reads the workspace's active entitlement (plan, source, start/end date), never Stripe directly. Sources: `code`, `manual`, later `stripe` and `trial`.
  - [ ] **Access codes (testing phase and after launch for promos/partners):** a code grants a plan for a set duration; codes have max redemptions, an expiry date, and can be revoked. When an entitlement ends, the workspace returns to Free (applied changes stay, see task 8).
  - [ ] Add-ons: extra seats and extra projects, per unit.
  - [ ] The lowest paid tier is deliberately tight (1 project, 1 seat, capped AI credits) so upgrades have a clear reason.
  - [ ] **From launch (Stripe):** Checkout + Customer Portal; webhooks verified; daily reconciliation; optional trial (card required). Stripe becomes one more entitlement source; nothing else changes.

Starting plan shape (placeholders to tune):

| | Free | Starter | Pro | Agency |
|---|---|---|---|---|
| Projects | 1 | 1 | 5 | 25 |
| Environments / project | 1 | 2 | 3 | 3 |
| Seats (viewers free) | 1 | 1 | 3 | 10 |
| Pages / scan | 50 | 500 | 2,000 | 10,000 |
| Scheduled re-scans | none | weekly | weekly | daily |
| AI credits / month | 0 | ~200 | ~1,000 | ~5,000 |
| Push + rollback | no | yes | yes | yes |
| Search Console | no | yes | yes | yes |
| Free Viewer seats | no | yes | yes | yes |
| Admin/Editor roles + approvals | no | no | yes | yes |
| Bring your own key | no | yes | yes | yes |

### 14. Platform admin
- **Who:** platform admins only (the owner), listed in a server-side allowlist table; not a workspace role.
- **Flow:** separate admin area in the web app.
- **Acceptance criteria:**
  - [ ] Create access codes (plan, duration, max redemptions, expiry, note); the full code is shown once; list (filter by status, row count shown), see redemptions, revoke (with a confirmation step).
  - [ ] See workspaces, their plan/entitlement, sites, and usage (scans, AI credits); grant or end a manual entitlement.
  - [ ] Reset a user's two-step verification (after confirming their identity out of band); audited.
  - [ ] Every admin action is written to the audit log; admin routes check the allowlist on the server.

## Out of scope for v1
- **Content auto-apply** (headings, FAQ blocks, body copy pushed into posts). v1 gives copy-ready suggestions only. Later: Gutenberg and Classic editor first, only on sites detected as using them; requires deep research into builder storage formats and heavy testing. v1's plugin already reports editor/builder per page to prepare for this.
- **Agency reporting**: monthly client-ready / white-label PDF reports.
- **Rank tracking and keyword/competitor/backlink data**: paid add-on via a data provider (e.g. DataForSEO), starting with rank tracking. v1's data layer is designed so it plugs in without a rewrite.
- **Other connectors**: Shopify, headless/React sites (e.g. Contentful), other CMSs. Each implements the shared connector interface.
- **JS-snippet / edge "lite" connector** for sites where nothing can be installed (Wix etc.). Weak for GEO because most AI crawlers don't run JavaScript.
- **Translated UI** (Spanish first). v1 UI is English but built translation-ready.
- **Headless-browser rendering for public scans** (paid connected scans only, if needed).

## Data
| Data | Stored where | Sensitive? | Who can see/edit |
|---|---|---|---|
| User accounts, sessions | Auth provider + app DB | Personal | The user; Owner sees member list |
| Workspaces, members, roles | App DB | Personal (names, emails) | Workspace members per role |
| Projects, environments, connection keys | App DB (keys encrypted) | Credentials | Owner/Admin; keys never shown after creation |
| Scans, pages, page facts, scores, issues | App DB | No (public site data) | Workspace members |
| Business Profile | App DB | Business info | Workspace members; Editor+ edits |
| Recommendations, AI cache, AI usage logs | App DB | No | Workspace members; usage visible to Owner/Admin |
| Change sets and change history (old/new values) | App DB (source of truth) + plugin table (old values) | No | Workspace members; actions per role |
| User AI keys | App DB, encrypted per row, key held outside DB | Credentials | Write-only; shown masked |
| Google OAuth tokens | App DB, encrypted | Credentials | Owner/Admin; never shown |
| Plans, entitlements, access codes, redemptions | App DB (codes stored hashed) | No | Owner sees own plan; platform admins manage codes |
| Billing (from launch: subscription status) | Stripe + app DB mirror | Payment (card data only in Stripe) | Owner |
| Audit log | App DB | Personal (who did what) | Owner/Admin |

## Integrations
- **Auth provider**: Supabase Auth (ADR-0003): email magic link, email + password, Google login, MFA.
- **Stripe** (from launch, ADR-0008): Checkout, Customer Portal, webhooks, trials, add-ons. Testing phase uses access codes instead.
- **AI providers**: OpenRouter, Anthropic, OpenAI, Google behind one AI layer. Development uses free keys (OpenRouter free models or Google AI Studio); production built-in AI uses a low-cost paid model (free tiers have low rate limits, no SLA, and Google's free tier may use prompts to improve products).
- **Google Search Console API** (OAuth) and **PageSpeed Insights API**.
- **Cloudflare Turnstile** for public scans.
- **Transactional email**: Resend (from the tester stage) for sign-in emails, invites, and alerts.
- **Error monitoring**: Sentry (from day one).
- **Google Cloud KMS** for encrypting stored secrets (ADR-0007).
- **WordPress plugin** (PHP): signed REST API; Yoast / Rank Math / AIOSEO field support; cache purge for common caching plugins and hosts; self-hosted updates in v1 (e.g. Plugin Update Checker).

## Non-functional requirements
- **Scale:** year 1 — hundreds of workspaces, thousands of connected sites, tens of thousands of public scans per month.
- **Performance:** dashboard screens load under 2s; a public light scan returns in under ~30s.
- **Availability:** 24/7 SaaS; pushes and scans run in background jobs with retries.
- **Devices:** desktop-first, fully responsive; UI should feel calm, not overwhelming, for long sessions (references: Semrush, WP Engine).
- **Accessibility:** WCAG 2.2 AA.
- **Compliance:** GDPR/CCPA basics: privacy policy, terms, account and data deletion, data export, cookie consent where needed. wordpress.org plugin guidelines from day one (GPL, no obfuscation, external service disclosed with terms/privacy links, no tracking without consent).
- **Languages:** English UI, translation-ready (all strings in translation files); recommendations follow each site's language.

## Launch checklist (product)
- [ ] Switch built-in AI from free keys to a low-cost paid model; set per-plan AI credit quotas from measured cost per customer.
- [ ] Set final prices, limits, and add-on prices.
- [ ] **Integrate Stripe** (Checkout, Customer Portal, webhooks) as an entitlement source; move testers from codes to paid plans or extended codes.
- [ ] **Submit the WordPress plugin to wordpress.org 4–6 weeks before public launch** (review can take weeks).
- [ ] Walk through the pre-launch checklist in `docs/SECURITY.md`.

## Open questions
- Product name (owner).
- Final prices, plan limits, add-on prices, trial on/off (owner, after measuring costs in testing).
- Which AI models for Business Profile and bulk suggestions (ADR-0006 stays Proposed until models are compared on sample sites for cost and quality).
- SEO/AEO/GEO check weights: starting list and weights defined in `docs/superpowers/specs/2026-10-13-2a-scan-engine-public-scan-design.md` §5; calibrated on ~20 sites before testers, then tuned in testing.
- Plan structure, signal research, and post-type defaults: see `docs/NOTES.md`.
- Expect changes from tester feedback; update this file when scope changes.
