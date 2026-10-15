# Security baseline: WP Dashboard (working name)

> Baseline: OWASP Top 10 (2021) and OWASP ASVS 4.0 Level 1, adapted for a JavaScript web app. The always-on rules also live in `CLAUDE.md`; this file adds the reasoning and the pre-launch checklist. Sensitive data for this app is listed in `docs/REQUIREMENTS.md` → Data.

## Threat model
- **Assets worth stealing or breaking (most critical first):**
  1. **The push channel into customer WordPress sites.** Abuse = rewriting SEO, injecting redirects or schema on thousands of sites at once. This is the crown jewel.
  2. **Stored secrets:** per-environment plugin keys, users' AI provider keys (direct financial value), Google OAuth refresh tokens (Search Console data).
  3. **Workspace data isolation:** one customer reading or changing another's projects, scans, change history.
  4. **Platform admin access:** access-code creation (free paid plans), entitlement changes, cross-workspace visibility.
  5. **Platform AI and API budget:** the platform AI key and PageSpeed quota (cost and availability).
  6. **User accounts and personal data:** emails, names, audit log IPs.
- **Who might attack:**
  - Bots: credential stuffing, sign-up abuse, scraping the public scanner to crawl third-party sites.
  - Opportunistic users: free-plan abuse, trying other workspaces' IDs, guessing or sharing access codes.
  - Malicious site content: pages crafted to inject prompts into the AI or exploit the crawler (SSRF, huge responses, redirect loops).
  - Attackers targeting a customer site: forging plugin requests, replaying captured requests, stealing a site's connection key.
  - Insiders in a customer workspace: an Editor trying to push to production without approval.
- **Entry points:**
  - Public pages and the public scan endpoint.
  - Auth endpoints (Supabase Auth), invite acceptance, access-code redemption.
  - Dashboard server actions and route handlers.
  - Plugin API `/api/plugin/v1/*` (token exchange, events, rollback reports).
  - The plugin's REST endpoints on customer sites, and its admin screens (settings, revert-all, per-page panel).
  - Outbound fetches by the crawler (SSRF surface).
  - AI inputs built from crawled page content (prompt injection).
  - Platform admin area.
  - From launch: Stripe webhooks.

## Rules

### Secrets
- Anything in the client bundle is public. In Vite, every `VITE_*` variable ships to the browser; in Next.js, every `NEXT_PUBLIC_*` does. Only public keys (e.g. a Stripe publishable key, a Supabase anon key) may use them.
- Server secrets stay in server code and the host's env settings. `.env*` files are in `.gitignore`; commit only `.env.example` with no values.

### Authentication and sessions
- Use a proven auth provider or library; never hand-roll password hashing or tokens.
- Store session tokens in `httpOnly`, `Secure`, `SameSite=Lax` (or `Strict`) cookies, not `localStorage`.
- Rate-limit sign-in, sign-up, password reset, and OTP endpoints.
- Password reset and email-change flows expire and are single-use.

### Authorization (the most common real-world failure)
- Every API route, server action, and database query checks the user's permission on the server. Hiding a button in the UI is not access control.
- Check ownership on every record ID coming from the client (no reading `/api/invoices/123` just by changing the number).
- Next.js: middleware alone is not authorization; check again inside each route handler and server action.
- Supabase: Row Level Security enabled on every table, with policies. Firebase: security rules deny by default. Never ship with test-mode rules.
- `workspace_members` and `invitations` are read-only through the Supabase REST API (RLS); all writes go through `@svp/db` services with explicit role, plan, and seat checks. A check constraint forbids Owner invitations; a trigger keeps at least one Owner and blocks owner-role changes by signed-in non-owners. Invite tokens are 256-bit, stored hashed, single use, bound to the invited email.
- The Supabase secret key (`SUPABASE_SECRET_KEY`) is server-only and used only by platform-admin tools (Auth Admin API).

### Input and output
- Validate all input on the server with a schema (e.g. Zod): type, length, format, allowed values.
- React escapes text by default. `dangerouslySetInnerHTML` only with DOMPurify-sanitized content.
- Never put user input into `href`/`src` without allowing only `https:`/`mailto:` schemes (blocks `javascript:` URLs).
- Use parameterized queries or the ORM; never build SQL from strings.
- File uploads: check type and size on the server, store outside the web root or in object storage, serve with safe content types.

### Transport and headers
- HTTPS everywhere, HSTS on.
- Content-Security-Policy, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `frame-ancestors 'none'` (or X-Frame-Options: DENY), set in the host or framework config.
  - Implemented: nonce-based CSP per request in `apps/web/src/proxy.ts` (policy in `src/lib/csp.ts`, no `unsafe-inline`/`unsafe-eval` for scripts in production); other headers in `next.config.ts`. E2E tests fail on any CSP violation. A new third-party script, font, image host, or API called from the browser needs a CSP change.
- CORS: allow only your own origins; never `*` with credentials.

### Dependencies
- Prefer maintained, widely used packages. Check before adding anything obscure.
- `npm audit --omit=dev` has no high or critical issues before each release.
- Lockfile committed.

### Errors and logging
- Users see friendly errors; stack traces and internal details only in server logs.
- Never log passwords, tokens, full card numbers, or unnecessary personal data.
- Log sign-ins, permission failures, and admin actions.

### Payments (if applicable)
- Use hosted checkout or payment elements (Stripe Checkout/Elements); card data never touches our servers.
- Verify webhook signatures; treat webhooks as untrusted input.

### Privacy
- Collect only the data the requirements need. Users can delete their account and data.
- Cookie/analytics consent where the audience requires it (EU/UK/California).

## App-specific rules

### Plugin connection and operations (ADR-0009)
- Per-environment key pairs; HMAC-SHA256 over method, path, body hash, timestamp, nonce; reject outside a 5-minute window or on a seen nonce. Verify the signature **before** parsing or acting on anything else.
- The plugin executes only its fixed, versioned operation set. No eval, no arbitrary options/postmeta writes, no file writes except `llms.txt`/robots rules through WordPress APIs.
- The plugin validates and sanitizes every value itself (never trusts the app): schema must parse as JSON-LD, URLs are `https:` and same-site for redirects unless an Admin enabled external targets, text fields length-capped and sanitized.
- Disconnect from either side revokes keys immediately. Keys are rotatable.

### Worker and RLS bypass (ADR-0005)
- The worker's service connection bypasses RLS. Every worker query goes through `forWorkspace(job.workspaceId)`; a lint rule flags raw queries; cross-workspace tests must fail closed.
- Job payloads carry IDs only, never secrets.

### Secrets at rest (ADR-0007)
- AI keys, Google tokens, and plugin secrets are envelope-encrypted with the deployment stage's Cloud KMS key. Write-only from the UI (masked, last 4 chars). Decrypted only in the process that uses them, for the duration of the call; never logged, never sent to the browser or to Sentry.
- A user's failing AI key never falls back silently to the platform key.

### Crawler (ADR-0010)
- Block private, loopback, link-local, CGNAT, multicast, and cloud-metadata addresses (IPv4 and IPv6), checked at connect time (stops DNS rebinding) and after every redirect. Only `http`/`https`, standard ports.
- Timeouts, max response size, max redirects, polite concurrency, robots.txt respected, named user agent.
- Implemented in `packages/crawler/src/guard.ts`: our own DNS lookup at connect time refuses any non-unicast answer (private, loopback, link-local incl. 169.254.169.254, CGNAT, multicast, ULA, IPv4-mapped judged as its IPv4, deprecated IPv4-compatible `::/96` refused); the socket connects to the checked address; IP literals are checked before any request; ports 80/443 only; redirects are followed manually and re-checked per hop (max 5); 10 s / 2 MB per response; 25 s per public scan. Loopback is allowed only when `APP_STAGE=local` and `SCAN_ALLOW_LOOPBACK_PORTS` is set (e2e fixture site); never set in staging or production.
- Public scans: Turnstile verified server-side for signed-out users, before any database work; outside `APP_STAGE=local` the token must match this request's hostname and the `public-scan` action, and results from Cloudflare's testing keys are refused. Client IP comes from `x-vercel-forwarded-for` / `x-forwarded-for`, which Vercel overwrites (not spoofable there; revisit on any other host or proxy). 5/hour per IP hash, 20/hour per user (ADR-0011); results readable only by their random id, `noindex` and `no-referrer`; signed-out pages receive only the top 5 issues.

### AI (ADR-0006)
- Page content is untrusted input. AI output is data: validated with Zod, length-capped, sanitized like any user input, never executed or rendered as HTML, and never reaches a live site without a human push.

### Roles, approvals, and admin
- Production pushes, promotions, and rollbacks check role and the project's approval rule on the server.
- Platform admin routes check the `platform_admins` allowlist on the server; MFA required for platform admins; every admin action is audit-logged.
- Access codes are random (≥ 128 bits), stored hashed, single display, rate-limited redemption, revocable.

## Checkpoints
- **Before merging** any auth, permissions, payments, file upload, or data-model change: run `/security-review`.
- **Before launch:** walk through the checklist below with Claude and fix or consciously accept each item.

## Pre-launch checklist
- [ ] No secrets in the repo, git history, or client bundle (search the built `dist/` / `.next/` for key prefixes)
- [ ] Every API route and server action checks auth and ownership
- [ ] Database access rules (RLS / security rules) enabled and tested with a second account
- [ ] Server-side validation on every input
- [ ] Rate limiting on auth endpoints
- [ ] Session cookies are httpOnly + Secure + SameSite
- [ ] Security headers present (check with securityheaders.com)
- [ ] `npm audit --omit=dev`: no high/critical
- [ ] Error pages show no stack traces in production
- [ ] Backups configured for the database, and a restore tested once
- [ ] Account deletion works
- [ ] `/security-review` run on the full codebase
- [ ] Plugin: signature, timestamp, and replay checks tested; operation set fuzzed with malformed values; capability checks on all admin screens
- [ ] Staging and production use real Turnstile keys whose widget hostnames list only that stage's domains
- [ ] `/bot` gives a verifiable crawler identity (fixed outbound IPs or Web Bot Auth) instead of only a user agent rule, if one exists by then (see NOTES.md, firewalls)
- [ ] Crawler SSRF tests pass (private IPs, IPv6, redirects to internal hosts, DNS rebinding)
- [ ] Worker cross-workspace tests pass; no raw queries outside `forWorkspace`
- [ ] Secrets: KMS keys per deployment stage (production key only in `svp-prod`); no plaintext secrets in DB, logs, or Sentry events
- [ ] Platform admins have MFA; access codes hashed and rate-limited
- [ ] Stripe webhooks verified (from launch)
- [ ] Plugin passes wordpress.org guidelines review (Plugin Check tool) before submission
