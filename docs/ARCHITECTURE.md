# Architecture: <product name>

> Built from `docs/REQUIREMENTS.md`. Written before implementation; update it when the architecture changes. Each significant choice gets a decision record in `docs/adr/`.

## Overview
<3-5 sentences and a simple diagram (mermaid) of the main pieces: client, API, database, auth, third parties.>

## Stack
| Layer | Choice | Why (link ADR) |
|---|---|---|
| Frontend | <Vite SPA / Next.js / Nuxt> | |
| Backend / API | <Next.js route handlers, Express, Supabase, Firebase…> | |
| Database | | |
| Auth | <provider; session vs token> | |
| File storage | | |
| Email / notifications | | |
| Hosting | <Vercel, Netlify, Fly, Render…> | |

## Data model
<Main entities, key fields, relationships. Mark sensitive fields.>

## Data flow
<How a typical request travels: UI → API → DB → back. Where state lives on the client (server state vs UI state).>

## Auth and permissions
- **Identity:** <how users sign in>
- **Authorization:** <role/permission model>
- **Enforced at:** the server/database for every read and write (never only in the UI).

## Environments and config
- Environments: <local, preview, production>
- Secrets live in: <host's env settings / secret manager>. Never in the repo or in client-exposed variables.

## Folder structure
<Top-level layout and what goes where.>

## Error handling and logging
<How errors reach the user, what gets logged, where logs go. Never log secrets or personal data.>

## Testing
<What is tested where: unit, integration, end-to-end. The critical flows that must have tests.>

## Risks and trade-offs
- <known limitations, things to revisit at scale>
