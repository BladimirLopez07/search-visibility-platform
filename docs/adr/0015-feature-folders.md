# ADR-0015: Feature folders inside each package

- **Date:** 2026-10-08
- **Status:** Accepted

## Context
ADR-0001 splits the repo by runtime (apps/web, apps/worker, shared packages). Inside the packages, code was grouped by technical layer: `packages/db/src/schema/billing.ts` held plans, entitlements, access codes, and add-ons together, and `services/` held the logic. Changing one feature meant finding it in up to five places, one of them unguessable from its name. Five sub-projects are still to come (crawler and scoring, plugin and connector, change sets, AI, scheduling), and most work happens in fresh AI sessions that only know what they can read. The layout itself should say where a change belongs.

## Options considered
1. **Keep layers (`schema/`, `services/`):** familiar, but each new feature spreads across shared files, and a session has to search to find it.
2. **Layer-first like Kotlin/Android "clean architecture" (`domain/`, `data/`, `service/`, `api/`) with repository interfaces for every table:** clear roles, but there is one database and Drizzle is already a typed data layer, so the interfaces would be ceremony with no second implementation; one feature still spreads across four top-level folders.
3. **One folder per feature inside each package, with fixed file names, and interfaces only where there is more than one implementation:** a feature lives in about three predictable places (rules, data, screens); runtime boundaries stay as in ADR-0001.

## Decision
Option 3.

- **Feature names** are shared across packages and screens. Current: `accounts`, `workspaces`, `plans`, `access-codes`, `audit`, `rate-limit`. Planned: `projects`, `scans`, `scoring`, `connectors`, `change-sets`, `ai`, `alerts`. A new feature picks one name and uses it everywhere.
- **`packages/core/src/<feature>/`**: `rules.ts` (pure logic and types, no database) and `rules.test.ts`.
- **`packages/db/src/<feature>/`**: `schema.ts` (tables, enums, RLS policies), `service.ts` (queries and trusted writes), `service.test.ts`. The package root holds only shared plumbing: `client.ts`, `rls.ts`, `schema.ts` (re-exports every feature's tables for Drizzle and migrations), `index.ts`; `scripts/` holds CLI entry points.
- **`apps/web/src/app/`** stays organized by URL (a Next.js rule). Each route folder holds its page, its client components, and its `actions.ts`. `src/server/` holds cross-cutting server helpers (session, admin guard, env), `src/components/ui` and `src/components/shell` the design system (DESIGN.md).
- **Interfaces** only where something is genuinely swapped: the key wrapper (local key vs KMS), connectors (WordPress now, others later), AI providers.
- **Code map:** `docs/ARCHITECTURE.md` → "Code map" lists each feature and its folders. Adding a feature means adding its row.

## Why
The folder names answer "where do I change X?" without reading the project, which matters most for new contributors and for AI sessions that start without memory. Fixed file names make every feature folder look the same. Keeping runtime packages (ADR-0001) means the worker can still share data code with the web app.

## Consequences
Easier: finding and changing a feature; adding a feature without editing shared files (except the one-line re-export in `db/src/schema.ts` and the package `index.ts`). Harder: a feature that spans two others (e.g. access codes write plan entitlements) imports across feature folders. Services import one direction only (no cycles). Schema files may reference each other's tables for foreign keys (e.g. `plans/schema.ts` ↔ `access-codes/schema.ts`); Drizzle resolves those references lazily, so that is safe. Migrations are unchanged: Drizzle reads the same tables through `db/src/schema.ts`. Revisit if a package grows so large that a feature needs sub-folders.
