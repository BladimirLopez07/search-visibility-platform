# Architecture: WP Dashboard (working name)

> **Status:** approved by owner (2026-10-01). Built from `docs/REQUIREMENTS.md` and `docs/superpowers/specs/2026-10-01-v1-product-design.md`. Written before implementation; update it when the architecture changes. Each significant choice has a decision record in `docs/adr/`.

## Overview
A Next.js web app (dashboard, marketing site, public scan page, and the API used by the UI and the WordPress plugin) runs on Vercel. Supabase provides Postgres (all data, plus the pg-boss job queue) and authentication. A separate Node worker (Railway in hosted stages, your machine during development) runs every slow or background job: crawling, scoring, PageSpeed, AI calls, pushes, verification, rollbacks, scheduled re-scans, and Search Console sync. A PHP plugin on each WordPress site connects to the app with per-environment keys and applies a fixed set of operations. Secrets are encrypted with keys held in Google Cloud KMS.

```mermaid
flowchart LR
  U[Browser] -->|HTTPS| W[Next.js web app<br/>Vercel]
  W -->|Drizzle, RLS as user| DB[(Supabase Postgres<br/>data + pg-boss queue)]
  W -->|Supabase Auth| AU[Supabase Auth]
  W -->|enqueue jobs| DB
  WK[Node worker<br/>Railway / local] -->|consume jobs, service connection| DB
  WK -->|crawl| SITES[Public websites]
  WK -->|signed REST| WP[WordPress plugin<br/>customer sites]
  WP -->|signed REST: events, rollback reports| W
  WK --> PSI[Google PageSpeed API]
  WK --> GSC[Google Search Console API]
  WK --> AI[AI providers<br/>OpenRouter / Anthropic / OpenAI / Google]
  W & WK --> KMS[Google Cloud KMS]
  W & WK --> SE[Sentry]
  W --> EM[Resend email]
  W -.from launch.-> ST[Stripe]
```

## Stack
| Layer | Choice | Why (ADR) |
|---|---|---|
| Code layout | pnpm workspaces + Turborepo monorepo; TypeScript everywhere except the PHP plugin | [ADR-0001](adr/0001-monorepo.md) |
| Frontend + API | Next.js (App Router), React, server actions + route handlers | [ADR-0002](adr/0002-nextjs-on-vercel.md) |
| Database | Supabase Postgres | [ADR-0003](adr/0003-supabase-postgres-and-auth.md) |
| Auth | Supabase Auth: emailed 6-digit code (passwordless), Google, MFA (authenticator app); httpOnly cookies via `@supabase/ssr`; server-only auth calls | [ADR-0003](adr/0003-supabase-postgres-and-auth.md) |
| Database access | Drizzle ORM; schema + RLS policies in code; `drizzle-kit generate` + `migrate` | [ADR-0004](adr/0004-drizzle-orm.md) |
| Background jobs | pg-boss queue in Postgres; separate Node worker | [ADR-0005](adr/0005-pgboss-and-worker.md) |
| AI | Vercel AI SDK over OpenRouter / Anthropic / OpenAI / Google; Zod structured output; models TBD | [ADR-0006](adr/0006-ai-layer.md) (Proposed) |
| Secret encryption | Envelope encryption with Google Cloud KMS (local stage: env master key) | [ADR-0007](adr/0007-kms-envelope-encryption.md), [ADR-0013](adr/0013-local-master-key-until-kms.md) |
| Plans and billing | Entitlements + access codes now; Stripe at launch | [ADR-0008](adr/0008-entitlements-and-access-codes.md) |
| Plugin connection | Redirect authorization (code + state + PKCE) with code fallback; HMAC-signed requests | [ADR-0009](adr/0009-plugin-connection-protocol.md) |
| Crawler | undici + cheerio + robots-parser + SSRF guard; no headless browser in v1 | [ADR-0010](adr/0010-crawler.md) |
| Rate limiting / bot protection | Postgres-based rate limits + Cloudflare Turnstile | [ADR-0011](adr/0011-rate-limiting.md) |
| File storage | None in v1 (no uploads). Supabase Storage if needed later | — |
| Email | Resend + React Email (from tester stage) | [ADR-0012](adr/0012-operational-services.md) |
| Monitoring | Sentry (web + worker) from day one | [ADR-0012](adr/0012-operational-services.md) |
| Hosting | Vercel (web), Railway (worker, from tester stage), Supabase (DB) | [ADR-0002](adr/0002-nextjs-on-vercel.md), [ADR-0005](adr/0005-pgboss-and-worker.md) |
| Code layout | Feature folders inside each package; code map below | [ADR-0015](adr/0015-feature-folders.md) |
| Scale | Tenant and foreign-key indexes (checked in CI), partitioned high-volume tables, retention, write-on-change, latest pointers | [ADR-0016](adr/0016-scale-rules.md) |
| UI | base-ui + Tailwind v4 + cva/clsx/tailwind-merge; lucide-react; Sonner; input-otp; tokens and patterns in DESIGN.md | [ADR-0014](adr/0014-ui-stack.md) |

## Data model
Most tables carry `workspace_id` (denormalized) so RLS policies stay simple: "member of this workspace". 🔒 = sensitive.

**Accounts and access**
- `profiles` (user_id → `auth.users`, name, avatar) 🔒 personal
- `workspaces` (id, name, created_by)
- `workspace_members` (workspace_id, user_id, role: owner | admin | editor | viewer)
- `invitations` (workspace_id, email 🔒, role, token_hash, expires_at, accepted_at)
- `platform_admins` (user_id) — allowlist for the admin area
- RLS helper functions in schema `app`: `is_member(ws)`, `has_role(ws, roles[])`, `shares_workspace(user)` (security definer, migration 0000); trigger `app.handle_new_user()` creates a profile for each new auth user
- `audit_log` (workspace_id nullable, actor_user_id, actor_type: user | system | wordpress | platform_admin, action, target_type, target_id, metadata, ip 🔒, created_at)

**Plans and billing**
- `plans` (id, name, limits jsonb, features jsonb, is_public, sort)
- `entitlements` (workspace_id, plan_id, source: code | manual | stripe | trial, starts_at, ends_at, access_code_id, stripe_subscription_id)
- `access_codes` (id, code_hash, code_hint, plan_id, duration_days, max_redemptions, redeemed_count, expires_at, revoked_at, note, created_by)
- `code_redemptions` (access_code_id, workspace_id, user_id, redeemed_at)
- `addons` (workspace_id, type: seat | project, quantity, source) — schema in v1, used from launch

**Sites**
- `projects` (workspace_id, name, domain, settings jsonb: require_prod_approval, scan_schedule, ignored_url_patterns)
- `environments` (project_id, workspace_id, kind: production | staging | dev, url, status: pending | connected | disconnected, plugin_version, site_info jsonb: WP version, SEO plugin(s), active theme, connected_at, latest_scan_id: pointer for dashboards, ADR-0016)
- `environment_keys` (environment_id, key_id, secret_ciphertext 🔒, wrapped_dek 🔒, created_at, revoked_at)
- `connection_requests` (workspace_id, project_id, environment_kind, one_time_code_hash, auth_code_hash, pkce_challenge, state, expires_at, used_at)
- `business_profiles` (project_id, workspace_id, fields jsonb, field_sources jsonb, detected_by_ai, updated_by)

**Scans and scores**
- Scoring rules: versioned code in `packages/core/src/scoring/rules-v1/` (owner decision 2026-10-13; no `scoring_configs` table). Every result stores its version.
- `scans` (environment_id, workspace_id, trigger: manual | scheduled | publish | public, status, scoring_version, pages_found, pages_scanned, incomplete, started_at, finished_at)
- `pages` (environment_id, workspace_id, url, url_hash, wp_post_id, post_type, editor, last_content_hash)
- `page_snapshots` (scan_id, page_id, status_code, facts jsonb, content_hash) — partitioned monthly; written only when content_hash changes; retention per ADR-0016
- `page_scores` (scan_id, page_id, seo, aeo, geo, check_results jsonb) — partitioned monthly; retention per ADR-0016
- `site_scores` (scan_id, seo, aeo, geo, issue_counts jsonb)
- `issues` (environment_id, workspace_id, check_id, page_id nullable, severity, status: open | fix_drafted | applied | ignored | resolved, first_seen_scan_id, last_seen_scan_id, ignore_reason)
- `speed_results` (url_hash, strategy, lab jsonb, field jsonb, fetched_at) — shared cache, not per workspace
- `public_scans` (id, origin, ip_hash, user_id, status: queued | running | done | failed, pages_total, pages_done, scoring_version, result jsonb, error, created_at, started_at, finished_at) — anonymous light scans; not tenant data; RLS on, no policies; kept 30 days

**AI**
- `ai_provider_keys` (workspace_id, provider, secret_ciphertext 🔒, wrapped_dek 🔒, last4, created_by, last_error)
- `recommendations` (page_id, workspace_id, issue_id, field, suggested_value jsonb, source: rule | ai, model, status: new | accepted | edited | dismissed)
- `ai_cache` (cache_key = hash(prompt version + model + inputs), output jsonb, model, created_at)
- `ai_usage` (workspace_id, provider, model, key_source: platform | byok, input_tokens, output_tokens, credits, est_cost, job_id, created_at)

**Changes**
- `change_sets` (project_id, environment_id, workspace_id, name, status: draft | awaiting_approval | approved | applying | applied | verified | partially_failed | failed | rolled_back, created_by, approved_by, approval_comment, promoted_from_id)
- `changes` (change_set_id, workspace_id, page_id nullable, operation, target jsonb, old_value jsonb, new_value jsonb, status, verify_status, error, applied_at, rolled_back_at, rollback_source: app | wordpress, rollback_by)

**Monitoring and Google**
- `alerts` (workspace_id, project_id, type, payload jsonb, created_at) + `alert_reads` (alert_id, user_id)
- `notification_prefs` (user_id, workspace_id, type, email, in_app)
- `gsc_connections` (project_id, workspace_id, property, refresh_token_ciphertext 🔒, wrapped_dek 🔒, connected_by)
- `gsc_daily_metrics` (project_id, date, query/page dimension, clicks, impressions, ctr, position)

**Infrastructure**
- `rate_limits` (key, window_start, count)
- `pgboss.*` — managed by pg-boss

## Scale
Planning case: thousands of workspaces with dozens of sites each (≈ 450,000 environments, ≈ 75 million pages). Account and billing tables stay small; scan history is what grows. Rules ([ADR-0016](adr/0016-scale-rules.md)):

| Rule | Applies to | How it's enforced |
|---|---|---|
| Index every `workspace_id` | every tenant table | `packages/db/src/indexes.test.ts` (CI) |
| Index every foreign key that cascades or sets null | every table | `packages/db/src/indexes.test.ts` (CI) |
| Monthly range partitions from the first migration | per-page-per-scan and per-event tables (`page_snapshots`, `page_scores`, `ai_usage`, `gsc_daily_metrics`; `audit_log` when it grows) | plan review + migration |
| Retention: full page detail for the last 5 scans per environment, summaries after that | scan tables | worker job (sub-project 2) |
| Store a snapshot only when the content hash changed | `page_snapshots` | scan job (sub-project 2) |
| Dashboards read "latest" pointers and summaries, never history scans | `environments.latest_scan_id`, `site_scores`, issue counts | plan review |
| Paginate or cap every user-growable list | projects, pages, issues, codes, members | plan review |
| Web via the pooler (`prepare: false`); heavy work in the worker | all | `client.ts`, ADR-0005 |

Volume per table at the planning case, and the next steps if limits are reached, are in ADR-0016.

## Data flow
- **UI reads/writes:** React Server Components and server actions call a data layer in `packages/db`. Each request runs inside a transaction **as the signed-in user** (`authenticated` role + JWT claims), so Postgres RLS applies, **and** the data layer checks role and ownership explicitly. Two layers, every time.
- **Client state:** server state comes from Server Components and server actions (revalidated after mutations); live job progress (scans, pushes) is polled from a status endpoint (Supabase Realtime can replace polling later). UI-only state (filters, open panels) stays in React state / URL search params.
- **Background work:** the web app enqueues a pg-boss job with `{ workspaceId, … }` and returns immediately. The worker processes it with a service connection (bypasses RLS) and **must scope every query by the job's `workspaceId`** through a `forWorkspace(id)` data-layer helper; queries without it fail code review and a lint rule.
- **Plugin → app:** `POST /api/plugin/v1/*` (token exchange, publish events, rollback reports, state). Signature verified before anything else.
- **App → plugin:** worker calls the site's `/wp-json/<namespace>/v1/*` (apply, rollback, state, purge-cache, health) with signed requests.
- **Scheduler:** pg-boss cron schedules re-scans, Search Console syncs, entitlement expiry, and cleanup.

## Auth and permissions
- **Identity:** Supabase Auth: email magic link, email + password, Google OAuth; MFA (TOTP) available, required for platform admins. Sessions in httpOnly + Secure + SameSite=Lax cookies via `@supabase/ssr`.
- **Authorization:** workspace roles (owner, admin, editor, viewer) per REQUIREMENTS; project rule "production pushes require admin approval"; plan features and limits from the active entitlement; platform admin via `platform_admins` allowlist.
- **Enforced at:** the server for every read and write: explicit checks in the data layer + RLS policies in Postgres. Next.js middleware only refreshes sessions and redirects; it never authorizes. The worker enforces workspace scoping in code (see Data flow).
- **Plugin side:** WordPress capabilities (`current_user_can`) for the per-page panel (edit that post) and revert-all / settings (`manage_options`).

## Deployment stages and config
> Terminology: **"environment"** always means a customer's WordPress site (production / staging / dev) inside a project. Copies of *our own app* are **deployment stages**: local, staging, production.

| Deployment stage | Web | Worker | Database | WordPress test sites |
|---|---|---|---|---|
| Local | `next dev` | `pnpm worker:dev` on your machine | Supabase CLI local stack (Docker) | wp-env (Docker), Local by Flywheel |
| Testers (staging) | Vercel (Hobby during non-commercial testing) | Railway | Supabase cloud project "staging" | owner's personal site and sample sites |
| Production (launch) | Vercel Pro | Railway | Supabase Pro project "production" | customers |

- Each stage has its own database, KMS key, Sentry environment tag, and API keys. No data or keys shared between stages.
- **Google Cloud: two projects.** `svp-nonprod` (owner's personal account) holds separate KMS keys and service accounts for local and staging; `svp-prod` (created under the company account at launch) holds production only.
- **Accounts:** local and staging run on the owner's personal accounts and free tiers; production accounts are created under the company name before launch (projects can be transferred where useful).
- Secrets live in: Vercel and Railway environment settings, and `.env.local` (git-ignored) for local. `.env.example` lists every variable with no values. Only Supabase URL/anon key, Turnstile site key, and Sentry DSN may use `NEXT_PUBLIC_*`.
- Google Cloud credentials: Vercel uses workload identity federation (no stored key); Railway and local use a service-account key limited to KMS encrypt/decrypt on that stage's key.

## Folder structure
```
apps/
  web/            Next.js app: (marketing), (app) dashboard, (admin) platform admin, api/plugin/v1, api/webhooks
  worker/         Node worker: pg-boss handlers, scheduler
packages/
  db/             Drizzle schema, RLS policies, migrations, data layer (asUser, forWorkspace)
  core/           shared types, Zod schemas, roles/permissions, plans & entitlement logic
  crawler/        fetching, SSRF guard, robots, extraction → page facts
  scoring/        pure scoring engine + versioned configs
  ai/             AI layer: providers, key selection, prompts, cache, metering
  connectors/     connector interface + WordPress client (signing, operations)
  crypto/         KMS envelope encryption, HMAC signing helpers
plugin/           WordPress plugin (PHP), its own tests and build
docs/             requirements, architecture, ADRs, security, setup, notes
```
Inside each package, code is grouped by feature, with fixed file names ([ADR-0015](adr/0015-feature-folders.md)):
`packages/core/src/<feature>/rules.ts`, `packages/db/src/<feature>/{schema,service}.ts`, tests next to the file they test.

## Code map
Where to change things. Add a row when a feature is added; use the same feature name in every package.

| Feature | Rules (`packages/core/src/`) | Data (`packages/db/src/`) | Screens and actions (`apps/web/src/app/`) |
|---|---|---|---|
| accounts (profiles, platform admins, user lookup) | — | `accounts/` | admin guard `src/server/admin.ts`; MFA reset `admin/users/` (Auth Admin API: `src/server/supabase-admin.ts`) |
| workspaces (members, roles, seats, invitations) | `workspaces/` (roles, permissions, seats, invite tokens) | `workspaces/` | `onboarding/`, `app/layout.tsx`, `app/workspaces/` (switcher), `app/settings/members/`, `invite/[token]/`; current workspace: `src/server/workspace.ts` |
| plans (plans, entitlements, add-ons) | `plans/` (catalog, limits, active plan) | `plans/` (incl. `seedPlans`) | `app/plans/` |
| access-codes (codes, redemptions) | `access-codes/` (generate, hash, normalize) | `access-codes/` | create/list/revoke: `admin/codes/`; redeem: `app/plans/actions.ts` |
| audit (audit log) | — | `audit/` | written by services, no screen yet |
| rate-limit | — | `rate-limit/` | used in `(auth)/sign-in/actions.ts`, `app/plans/actions.ts`, `app/settings/security/actions.ts` |
| scoring (rules v1, engine) | `scoring/` (facts, engine, `rules-v1/`: the grading rules) | — | report: `scan/[id]/scan-results.tsx`; run by the worker |
| public-scans (anonymous light scans) | `public-scans/` (origin rules, limits, error codes) | `public-scans/` | `scan/`, `scan/[id]/`, `api/public-scans/[id]/`, `bot/`; worker `jobs/public-scan*.ts`; queue `src/server/queue.ts`; Turnstile `src/server/turnstile.ts` |
| sign-in and MFA | — | (Supabase Auth) | `(auth)/sign-in/`, `auth/callback/`, `auth/sign-out/`, `app/settings/security/`; session: `src/server/session.ts`, `supabase.ts` |

Cross-cutting, not features:
- `packages/db/src/`: `client.ts` (connection), `rls.ts` (`asUser`), `schema.ts` (re-exports all tables for Drizzle and migrations), `columns.ts`, `scripts/` (CLI: seed, make-admin, e2e-seed); shared test fixtures in `packages/db/test/helpers.ts`.
- `packages/core/src/`: `errors.ts`, `observability.ts`.
- `apps/web/src/`: `server/` (env, db handle, session, guards, request), `lib/` (`csp.ts`, `safe-next.ts`, `cn.ts`, `format.ts`), `components/ui` and `components/shell` (design system, DESIGN.md; includes `components/ui/confirm-action.tsx` for irreversible actions and `components/ui/one-time-secret-dialog.tsx` for codes and invite links), `proxy.ts` (session refresh + CSP).
- `packages/crawler/`: safe fetching (`guard.ts`: SSRF guard; `fetch.ts`), robots/sitemap, HTML → facts (`extract.ts`), `crawl.ts`; `test/fixtures/site` is the shared fixture site (crawler tests, scoring snapshot, e2e); `pnpm --filter @svp/crawler scan <url>` for calibration.
- Tests: `apps/web/test/` (unit), `apps/web/e2e/` (Playwright; `fixtures.ts` fails on CSP violations).

## Error handling and logging
- **Users** see friendly messages and per-item status (scan incomplete, change failed with reason, "applied, not visible yet"). Never stack traces.
- **Jobs** retry with exponential back-off (limits per job type); permanent failures go to a failed state visible in the UI and to Sentry. Failure handling per scenario: see the design spec, section 8.
- **Sentry** in web and worker with environment tags; PII scrubbing on; request bodies, headers with tokens, AI keys, and page content excluded.
- **Structured logs** (JSON) to the host's log stream. Never log secrets, tokens, keys, full emails in bulk, or raw AI prompts containing user data.
- **Audit log** (database) for security-relevant actions (see REQUIREMENTS task 11, 14).

## Testing
- **Unit (Vitest):** scoring engine on stored HTML snapshots; crawler extraction; entitlement and permission logic; crypto and signing helpers; AI output schemas.
- **Integration (Vitest + local Supabase):** data layer with RLS (a second user/workspace must be denied); job handlers; plugin API signature verification and replay rejection.
- **Plugin (PHPUnit + wp-env in CI):** operations with Yoast, Rank Math, AIOSEO, none; safe mode with an unsupported SEO plugin; apply, verify, rollback, edited-since, revert-all; capability checks.
- **End to end (Playwright):** sign up → redeem code → connect local WordPress → scan → generate fix → push to staging → promote → rollback (app and WordPress side).
- **Security tests:** SSRF cases (private IPs, redirects, DNS rebinding), cross-workspace access, role matrix.
- **AI evaluation:** recorded sample pages to compare models on quality and cost (feeds ADR-0006).
- **CI (GitHub Actions):** typecheck, lint, unit + integration tests on every push; plugin tests and E2E on pull requests to `main`.

## Risks and trade-offs
- **Worker bypasses RLS.** Mitigated by mandatory `forWorkspace` scoping, lint rule, and cross-workspace tests. Revisit: run worker queries as a restricted role per job if scale allows.
- **Supabase Auth has no built-in organizations.** We build workspaces, invites, and roles ourselves (we need custom roles anyway).
- **pg-boss shares the main database.** Fine for year-1 volume; move to a dedicated queue (or separate DB) if job volume starts to affect app queries.
- **Many vendors** (Vercel, Supabase, Railway, Google Cloud, Sentry, Resend, later Stripe). Each is replaceable and adopted only when its phase needs it (see `docs/SETUP.md`).
- **No headless rendering.** JavaScript-only sites may score poorly; acceptable for WordPress (server-rendered). Revisit for React/headless connectors.
- **Vercel function time limits.** All long work runs in the worker; web requests only enqueue and read.
- **AI model choice unresolved** until evaluation (ADR-0006 Proposed).
