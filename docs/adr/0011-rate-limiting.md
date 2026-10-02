# ADR-0011: Postgres-based rate limiting and Cloudflare Turnstile; no Upstash in v1

- **Date:** 2026-10-01
- **Status:** Accepted

## Context
Public scans, auth endpoints, and the plugin API need abuse protection (SECURITY.md). Fewer vendors preferred.

## Options considered
1. **Postgres-based limits + Turnstile**: no new service; adequate at year-1 volume.
2. **Upstash Redis rate limiting**: built for serverless, fast; another vendor.
3. **Vercel WAF / firewall rules**: coarse, plan-dependent.

## Decision
Fixed-window counters in a `rate_limits` table (per IP hash, per account, per environment) + Cloudflare Turnstile on public scans and sign-up. Supabase Auth's own rate limits cover auth endpoints.

## Why
Solves the problem we have without adding a vendor.

## Consequences
Revisit with Upstash (or a WAF) if public-scan traffic puts load on the database.
