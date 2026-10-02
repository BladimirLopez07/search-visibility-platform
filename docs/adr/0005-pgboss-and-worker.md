# ADR-0005: pg-boss job queue and a separate Node worker

- **Date:** 2026-10-01
- **Status:** Accepted

## Context
Crawls, PageSpeed tests, AI batches, pushes, verification, rollbacks, scheduled re-scans, and Search Console syncs take seconds to minutes and need retries and scheduling (design spec §3, §8). Vercel functions have time limits.

## Options considered
1. **pg-boss in Postgres + Node worker on Railway**: no extra service; retries, cron, throttling, singleton jobs; queue shares the main DB.
2. **Trigger.dev / Inngest (managed)**: great DX and dashboards; another vendor and per-run pricing; still needs our crawler code somewhere.
3. **Redis + BullMQ**: mature; adds Redis.

## Decision
pg-boss. Worker is a Node service in `apps/worker`: runs locally during development, on Railway from the tester stage (Fly.io or Render are drop-in alternatives).

## Why
Fewest moving parts; the queue lives in the database we already have and is backed up with it.

## Consequences
The worker uses a service connection that bypasses RLS: every query must go through `forWorkspace(job.workspaceId)`; enforced by lint rule, code review, and cross-workspace tests. Revisit if job volume affects app queries (dedicated DB or managed queue).
