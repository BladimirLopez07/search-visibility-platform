# ADR-0012: Sentry from day one; Resend from the tester stage

- **Date:** 2026-10-01
- **Status:** Accepted

## Context
Most work happens in background jobs where failures are invisible without monitoring. Testers need reliable sign-in and invite emails; Supabase's default email is heavily rate-limited.

## Options considered
1. **Sentry** (errors, performance) vs host logs only.
2. **Resend** vs Postmark vs Amazon SES for transactional email.

## Decision
Sentry in web and worker from the first day of building (free tier), PII scrubbing on. Resend + React Email as Supabase Auth's custom SMTP and for invites/alerts, set up at the tester stage (needs a verified sending domain).

## Why
Background failures must be visible early; email is only needed once people other than the owner sign in.

## Consequences
Requires the product domain before the tester stage. Postmark/SES are drop-in alternatives.
