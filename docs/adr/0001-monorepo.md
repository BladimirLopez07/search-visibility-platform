# ADR-0001: Monorepo with pnpm workspaces and Turborepo

- **Date:** 2026-10-01
- **Status:** Accepted

## Context
The product has a web app, a background worker, shared logic (scoring, crawler, AI, connectors, crypto, data layer), and a PHP plugin (REQUIREMENTS tasks 3–8). The app and worker must share types and validation schemas exactly.

## Options considered
1. **Monorepo (pnpm workspaces + Turborepo)**: one repo, shared packages, atomic changes across app/worker/plugin; needs workspace tooling.
2. **Separate repos per app**: clear boundaries; shared code needs publishing/versioning, cross-cutting changes need multiple PRs.
3. **Single Next.js app containing the worker code**: simplest; mixes long-running job code into a serverless app and blurs boundaries.

## Decision
Monorepo with pnpm workspaces and Turborepo. Layout in `docs/ARCHITECTURE.md` → Folder structure. The plugin lives in `plugin/` with its own PHP tooling.

## Why
One developer, many shared types; atomic changes keep app, worker, and plugin protocol in sync. Turborepo caches builds and tests.

## Consequences
Easier: refactors, shared Zod schemas, one CI. Harder: initial tooling setup. Revisit if the plugin needs a separate public GPL repo for wordpress.org (it can be mirrored or split out then).
