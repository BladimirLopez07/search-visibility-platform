# Setup guide

> **Deployment stages** = copies of our own app: **local** (your Mac), **staging** (online, for testers, free tiers, your personal accounts), **production** (launch, paid plans, accounts under the company name). Not to be confused with customers' WordPress *environments*.

Accounts and services to create, **in the phase they're needed**. Don't create anything before its phase. Claude walks through each step with you when the phase starts; dashboards change over time, so if a screen looks different, ask rather than guess.

Secrets go into `.env.local` (local, git-ignored) or the host's environment settings. Never into code, chat, or git. `.env.example` lists every variable name.

---

## Phase 1: Before building (day one)

### 1. Local tools
- [ ] **Node.js 22 LTS** and **pnpm** (`corepack enable`).
- [ ] **Docker Desktop**: runs the local Supabase stack and local WordPress (wp-env).
- [ ] **Supabase CLI** (`brew install supabase/tap/supabase`).
- [ ] **PHP 8.x + Composer** (`brew install php composer`): for plugin tests.
- [ ] GitHub repo: done (`BladimirLopez07/search-visibility-platform`, private, HTTPS auth via `gh`).

### 2. Google Cloud (account now; KMS deferred, ADR-0013)
- [x] Google Cloud account (personal) and project `svp-nonprod` (local + staging). Production gets `svp-prod` under the company account at launch.
- [ ] Billing active on `svp-nonprod`. As of 2026-10-06 the account required a $30 prepayment and showed as inactive; check **Billing → Account management**.
- [x] **Local encryption key instead of KMS for now:** `LOCAL_MASTER_KEY` in `.env.local` (generate with `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`). Only works with `APP_STAGE=local`.
- [ ] **Before inviting outside testers (hard gate; needs active billing; see NOTES.md "Encryption keys by stage"):** enable the **Cloud KMS API**, key ring `svp`, keys `secrets-local` / `secrets-staging` (90-day rotation), service accounts `app-kms-local` / `app-kms-staging` with only **Cloud KMS CryptoKey Encrypter/Decrypter** on their key, JSON key outside the repo → `GOOGLE_APPLICATION_CREDENTIALS` + `KMS_KEY_NAME`. Then `pnpm --filter @svp/crypto kms:check` should print `GcpKmsKeyWrapper`.
- [ ] **When the scanner is built (sub-project 2):** enable the **PageSpeed Insights API**; create an **API key** restricted to that API → `PAGESPEED_API_KEY` (no billing needed).

### 3. Supabase
- [ ] Create a Supabase account (no cloud project needed yet: development uses the local stack via `supabase start`).

### 4. Sentry
- [ ] Create a Sentry account (free plan) and an organization.
- [ ] Two projects: `web` (Next.js) and `worker` (Node). Claude runs the setup wizard with you.
- [ ] Turn on data scrubbing (default) and add IP address scrubbing.

### 5. AI (development keys)
- [ ] **OpenRouter** account → API key (use free models during development) → `OPENROUTER_API_KEY`, and/or
- [ ] **Google AI Studio** API key → `GOOGLE_AI_API_KEY`. Free tier only for development: prompts may be used to improve Google's products, so use only test sites, never customer data.

### 6. Cloudflare Turnstile
- [ ] Cloudflare account → Turnstile → add a widget for the staging domain (and later production) → `NEXT_PUBLIC_TURNSTILE_SITE_KEY` + `TURNSTILE_SECRET_KEY` in Vercel. Local and CI use Cloudflare's test keys (already in `.env.example`).

---

## Phase 2: Tester stage

### 7. Product domain
- [ ] Choose the product name and buy the domain (needed for email sending and the tester URL). Dev and staging accounts stay on your personal Gmail.

### 7b. Google Cloud staging key
- [ ] In `svp-nonprod`: key `secrets-staging` + service account `app-kms-staging` (encrypt/decrypt on that key only).

### 8. Supabase cloud project "staging"
- [ ] Create project (region near your testers). Save URL, anon key, service-role key, and database connection strings into Vercel/Railway settings (never in code).
- [ ] Copy the **secret key** into Vercel as `SUPABASE_SECRET_KEY` (server-only; never `NEXT_PUBLIC_`).
- [ ] Auth: enable email (6-digit code, passwordless; magic-link template shows `{{ .Token }}` as in `supabase/templates/magic_link.html`) and Google; set site URL and redirect URLs; set custom SMTP (Resend, below).

### 9. Google OAuth (Google login + Search Console)
- [ ] In `svp-nonprod`: OAuth consent screen (app name, support email, privacy policy URL, scopes incl. Search Console read-only).
- [ ] OAuth client (web) with redirect URIs for Supabase Auth and the app's Search Console callback.
- [ ] Add testers as test users while the consent screen is in "testing" mode (up to 100). Testers will see your personal Gmail as the support email; fine for a private test group.
- [ ] Google sign-in: put the OAuth client ID and secret into Supabase Auth (Providers → Google; locally `[auth.external.google]` in `supabase/config.toml` via env vars), then set `NEXT_PUBLIC_GOOGLE_AUTH_ENABLED=true` so the app shows "Continue with Google".

### 10. Vercel
- [ ] Create account, import the GitHub repo, set the root to `apps/web`.
- [ ] Environment variables per deployment stage; connect the domain.
- [ ] Set up workload identity federation to Google Cloud for KMS (no key file on Vercel).

### 11. Railway
- [ ] Create account, new service from the GitHub repo (`apps/worker`), environment variables, KMS service-account key as a secret variable.
- [ ] Worker variables: `DATABASE_URL`, `APP_STAGE`, `APP_URL` (the web app's public URL). Never set `SCAN_ALLOW_LOOPBACK_PORTS`.

### 12. Resend
- [ ] Create account, add and verify the sending domain (DNS records), create an API key; configure as Supabase Auth custom SMTP.

### 13. Cloudflare Turnstile
- [ ] Add the production domain to the Turnstile widget.

---

## Phase 3: Before launch

### 13b. Company account (do this first, early in the phase)
- [ ] Create the company Google account (ideally Google Workspace on the product domain). All production accounts and the `svp-prod` Google Cloud project live under it.
- [ ] **Start early:** create `svp-prod`, set up its OAuth consent screen, and submit it for Google verification of the Search Console scope. Required before public launch and can take weeks.

### 14. Production (accounts under the company name)
- [ ] Google Cloud project `svp-prod` (own KMS key and service account), Supabase **Pro** project "production" (backups on), Vercel **Pro**, Railway production service, Sentry production environment.

### 15. Stripe
- [ ] Create account, complete business verification, products and prices per plan and add-on, Customer Portal settings, webhook endpoint + signing secret.

### 16. AI production key
- [ ] Paid account for the chosen low-cost model (ADR-0006), spending limits set in the provider dashboard.

### 17. wordpress.org
- [ ] wordpress.org account; submit the plugin 4–6 weeks before launch.
