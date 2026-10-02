# ADR-0003: Supabase for Postgres and authentication

- **Date:** 2026-10-01
- **Status:** Accepted

## Context
Data is highly relational (workspaces → projects → environments → pages → issues → changes). We need email/Google login, MFA, sessions, and database-level isolation between workspaces (REQUIREMENTS: Users and roles, Data).

## Options considered
1. **Supabase (Postgres + Auth + RLS)**: one vendor for DB and auth, RLS integrates with auth natively, generous free tier, standard Postgres (no data lock-in). No built-in organizations.
2. **Neon + Clerk**: Clerk has organizations, invites, roles out of the box; per-MAU pricing, auth data outside our DB, RLS needs JWT integration work.
3. **Neon + Better Auth**: auth data in our DB, organization plugin; more for us to operate and configure.

## Decision
Supabase: Postgres for all data (and the job queue, ADR-0005) and Supabase Auth (magic link, password, Google, MFA) with `@supabase/ssr` cookie sessions.

## Why
We need custom roles and project rules regardless, so Clerk's organizations save less than they seem. Keeping auth and RLS in one system is the simplest secure option.

## Consequences
We build workspaces, invitations, and roles ourselves. Supabase's built-in email is rate-limited, so custom SMTP (Resend) is required from the tester stage. Free projects pause after inactivity and lack backups: Pro plan at launch. The service-role key bypasses RLS (see ADR-0005 mitigation).
