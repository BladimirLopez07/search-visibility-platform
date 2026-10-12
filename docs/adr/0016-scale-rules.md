# ADR-0016: Scale rules for the data model

- **Date:** 2026-10-12
- **Status:** Accepted

## Context
The product targets agencies (REQUIREMENTS: "built for many sites"). A planning case: 5,000 workspaces × 30 sites × 3 environments ≈ 450,000 environments; ~500 pages per site ≈ 75 million pages. Account and billing tables stay small at that size. Scan data does not: one snapshot and one score row per page per scan, kept forever with weekly scans, is about 4 billion rows a year. The scan tables don't exist yet (sub-project 2), so the rules can be set before the first one is built.

## Options considered
1. **Keep everything, optimize later:** simplest now; later means migrating billions of rows under load.
2. **A separate analytics store (ClickHouse, BigQuery) for history from the start:** scales furthest; a second database to run, sync, and secure before there is any traffic.
3. **Postgres with explicit rules: tenant-scoped indexes, partitioned high-volume tables, retention, change-only writes, precomputed "latest" pointers:** stays on one database for years of growth; each rule is cheap if applied when a table is created.

## Decision
Option 3. Rules for every table and query:

1. **Tenant scoping.** Every row that belongs to a customer carries `workspace_id`, and every `workspace_id` column has an index that starts with it.
2. **Foreign key indexes.** Every foreign key that cascades or sets null on delete has an index that starts with it (Postgres doesn't create these automatically; without them a delete scans the whole child table). Rules 1 and 2 are enforced by `packages/db/src/indexes.test.ts`, which reads the migrated database in CI.
3. **High-volume tables are partitioned from their first migration.** Any table that gets rows per page per scan (`page_snapshots`, `page_scores`, and similar) or per event (`audit_log` once it grows, `ai_usage`, `gsc_daily_metrics`) uses monthly range partitions on its timestamp. Old months are dropped or archived, not deleted row by row.
4. **Retention.** Full page detail is kept for the most recent scans per environment (start: 5, tunable); older scans keep only their summary rows (`site_scores`, issue counts), which is what trend charts use. A worker job applies retention.
5. **Write on change.** A page snapshot is stored only when the page's content hash changed since the last scan; unchanged pages point to their last snapshot.
6. **Precomputed "latest" pointers.** Dashboards read current state from pointers or summary rows (for example `environments.latest_scan_id`, current issue counts), never "the newest row over all history" at request time.
7. **Bounded lists.** Every list a user can grow (projects, pages, issues, codes, members) is paginated (keyset pagination for large ones) or explicitly capped; no unbounded queries in request paths.
8. **Heavy work in the worker.** Scans, scoring, retention, and aggregation run as jobs (ADR-0005); web requests enqueue and read.
9. **Connections.** The web app connects through Supabase's pooler in transaction mode (`prepare: false`, already set in `packages/db/src/client.ts`); the worker may use a direct connection.

## Why
Each rule costs little when a table is created and is expensive to retrofit. Keeping one Postgres database (with Supabase compute upgrades and read replicas when needed) avoids running a second data store before it's justified. `workspace_id` on every row keeps the option to shard by workspace later (for example with Citus) without redesigning tables.

## Consequences
- Every plan that adds a table states which rules apply; the index test fails CI if rules 1–2 are missed.
- Partitioned tables need their primary key to include the partition column, and future months' partitions must exist ahead of time (a scheduled worker job, or `pg_partman`).
- Retention means old page-level detail is gone; product copy must not promise per-page history beyond the retention window.
- Revisit when: the database passes ~500 GB, p95 dashboard queries pass 300 ms on current hardware, or job volume slows app queries (then move pg-boss to its own database, per ARCHITECTURE "Risks"). Next steps in order: bigger compute, read replica for dashboards, history to an analytics store, sharding by workspace.
