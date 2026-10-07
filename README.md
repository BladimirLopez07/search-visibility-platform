# Search Visibility Platform (working name)

AI SEO/AEO/GEO scanning with one-click fixes pushed to WordPress. Docs: `docs/` (start with `REQUIREMENTS.md` and `ARCHITECTURE.md`).

Built with AI-assisted development (Claude Code). Requirements, architecture decisions (`docs/adr/`), security model (`docs/SECURITY.md`), and implementation plans (`docs/superpowers/`) are written and reviewed as part of the work.

## Local development
1. Prerequisites: `docs/SETUP.md` Phase 1 (Node 22 via `nvm use`, pnpm via corepack, Docker Desktop, Supabase CLI).
2. `pnpm install`
3. `pnpm db:start` (local Supabase on ports 553xx; Docker must be running)
4. `.env.local` at the repo root: copy `.env.example` and set `DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:55322/postgres`
5. `pnpm db:migrate && DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:55322/postgres pnpm db:seed`
6. `pnpm test` (integration tests need the local database running)
7. Web: `cp .env.local apps/web/.env.local && pnpm --filter @svp/web dev` → http://localhost:3000/api/health
8. Worker: `pnpm --filter @svp/worker dev`

## Workspace layout
- `apps/web` Next.js app · `apps/worker` background jobs (pg-boss)
- `packages/core` domain logic · `packages/db` schema, migrations, RLS, services · `packages/crypto` KMS envelope encryption
