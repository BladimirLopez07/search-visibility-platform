# Security baseline: <product name>

> Baseline: OWASP Top 10 (2021) and OWASP ASVS 4.0 Level 1, adapted for a JavaScript web app. The always-on rules also live in `CLAUDE.md`; this file adds the reasoning and the pre-launch checklist. Sensitive data for this app is listed in `docs/REQUIREMENTS.md` → Data.

## Threat model (fill in during architecture)
- **Assets worth stealing or breaking:** <user accounts, personal data, payments, admin access>
- **Who might attack:** <random bots, curious users, competitors>
- **Entry points:** <public pages, API routes, file uploads, webhooks, admin panel>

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

### Input and output
- Validate all input on the server with a schema (e.g. Zod): type, length, format, allowed values.
- React escapes text by default. `dangerouslySetInnerHTML` only with DOMPurify-sanitized content.
- Never put user input into `href`/`src` without allowing only `https:`/`mailto:` schemes (blocks `javascript:` URLs).
- Use parameterized queries or the ORM; never build SQL from strings.
- File uploads: check type and size on the server, store outside the web root or in object storage, serve with safe content types.

### Transport and headers
- HTTPS everywhere, HSTS on.
- Content-Security-Policy, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `frame-ancestors 'none'` (or X-Frame-Options: DENY), set in the host or framework config.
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
