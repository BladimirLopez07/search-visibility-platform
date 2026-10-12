<!-- project-setup:start -->
## Stack: React (Next.js) · Web app

## Design skills
- Layout, typography, color, UX review, polish: use Impeccable (`/impeccable <command>`).
- Motion/animation: use Emil Kowalski's skills (`animate`, `review-animations`, `improve-animations`), not `/impeccable animate`. Never run `/impeccable pin animate`.

## Planning (Superpowers)
Use Superpowers for substantial work, not for small fixes, copy changes, or single-component tweaks.
- New project, new feature, or unclear requirements: start with `superpowers:brainstorming`, then `superpowers:writing-plans` for the implementation plan.
- Prefer `superpowers:executing-plans` for small and medium plans; use `superpowers:subagent-driven-development` only for large plans (it spawns an agent per task).
- Bugs: `superpowers:systematic-debugging`. Before claiming work is done: `superpowers:verification-before-completion`.

## Project docs (source of truth)
- `docs/IDEA.md`: the original idea in the owner's words. Read it before brainstorming; never edit it.
- `docs/REQUIREMENTS.md`: what v1 is. Brainstorming fills it in from IDEA.md plus its questions; update it when scope changes.
- Build only what REQUIREMENTS.md covers. If a request goes beyond it, say so and offer to update the doc first.

## Kickoff order
1. `superpowers:brainstorming`, starting from `docs/IDEA.md`. Ask only about what IDEA.md leaves open. Save the result into `docs/REQUIREMENTS.md`.
2. Architecture: fill in `docs/ARCHITECTURE.md` from REQUIREMENTS.md, record each significant choice (framework, database, auth, hosting) as an ADR in `docs/adr/`, and fill in the threat model in `docs/SECURITY.md`. Get the owner's approval before writing code.
3. `/impeccable init`: reuse REQUIREMENTS.md answers instead of asking again.
4. `/impeccable shape <screen>` for key screens.
5. `superpowers:writing-plans`, based on the docs above.
6. Build → `/impeccable critique` → `/impeccable polish`.

## Architecture
- `docs/ARCHITECTURE.md` and `docs/adr/` record how the app is built and why. Follow them; to change a recorded decision, write a new ADR that supersedes the old one instead of silently diverging.
- New tables and queries follow the scale rules in ADR-0016 (indexes, partitioning, retention, latest pointers); `packages/db/src/indexes.test.ts` enforces the index rules.
- Finding code: start from the **Code map** in `docs/ARCHITECTURE.md`. New code goes in its feature folder with the fixed file names from ADR-0015; a new feature adds its row to the code map.

## Security (baseline: OWASP Top 10 + ASVS Level 1; details and pre-launch checklist in docs/SECURITY.md)
- Anything in the client bundle is public: no secrets in `VITE_*` / `NEXT_PUBLIC_*` variables or client code. `.env*` stays out of git.
- Every API route, server action, and query checks auth AND ownership on the server. UI hiding is not access control. Next.js middleware alone is not authorization.
- Supabase: RLS on every table. Firebase: deny-by-default rules. Never ship test-mode rules.
- Validate all input on the server with a schema (Zod). Parameterized queries or ORM only.
- No `dangerouslySetInnerHTML` without DOMPurify. User-supplied URLs: allow `https:`/`mailto:` only.
- Session tokens in httpOnly + Secure + SameSite cookies, not localStorage. Rate-limit auth endpoints.
- Use a proven auth provider; never hand-roll crypto or password handling.
- Before merging auth, permissions, payments, uploads, or data-model changes: run `/security-review`.
- Before launch: walk through the checklist in `docs/SECURITY.md`.

## Per stack
- React: Choose libraries with `pick-ui-library`. Explore UI alternatives with `prototype`.
- WordPress connector plugin: escape all output (`esc_html`, `esc_attr`, `esc_url`, `wp_kses_post`); sanitize all input (`sanitize_text_field` etc.); nonces + `current_user_can()` on every form and AJAX/REST handler; `$wpdb->prepare()` for queries; no secrets in plugin files.
<!-- project-setup:end -->

## Setup and accounts
- `docs/SETUP.md` lists every external account by phase. Only set up what the current phase needs, and walk the owner through it step by step.

## Notes
- `docs/NOTES.md`: the owner's notes (to revisit, research, ideas for later). When the owner says "add a note", put it there, not in REQUIREMENTS.md. Check it before designing the related feature.
