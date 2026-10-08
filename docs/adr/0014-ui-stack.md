# ADR-0014: UI stack

- **Date:** 2026-10-07
- **Status:** Accepted

## Context
Agency dashboard with dense data views, forms, side panels, and diffs; WCAG 2.2 AA; our own visual direction (The Inspection Report, calm finish), so components must be fully restylable. See REQUIREMENTS.md (all UI tasks) and DESIGN.md.

## Options considered
1. **Styled kit (MUI, Mantine, Chakra):** fast start, but its look has to be overridden everywhere to reach our direction.
2. **shadcn/ui (Radix + Tailwind, copied in):** good defaults, but a recognizable house style and more code we own up front.
3. **Headless primitives + Tailwind tokens:** we style every component from DESIGN.md tokens; accessibility comes from the primitives.

## Decision
- Unstyled accessible primitives: **base-ui** (`@base-ui/react`): Dialog, AlertDialog so far.
- Styling: **Tailwind CSS v4** with tokens in `apps/web/src/app/globals.css`; **cva** for variants; **clsx** + **tailwind-merge** in `cn()` so later classes win.
- **lucide-react** (icons), **Sonner** (toasts), **input-otp** (code inputs), **Zod** (server validation; same schemas client-side when needed).
- Fonts via `next/font`: **Public Sans** (UI), **JetBrains Mono** (codes and keys only).
- Added when their sub-project starts: **TanStack Table** + **Virtuoso** (tables, long lists), **recharts** (score history), **NumberFlow** (score deltas), **jsdiff** + **shiki** (change-set diffs), **cmdk** (⌘K), **motion** (only where CSS isn't enough), **React Hook Form** (larger forms).
- Accessibility checks: **eslint-plugin-jsx-a11y** (recommended rules) and **axe** in Playwright e2e.
- Auth calls only on the server; no browser Supabase client (httpOnly session cookies).

## Why
Headless primitives plus tokens give full control of the look without overriding a preset theme, while keyboard and screen-reader behavior comes from a maintained library.

## Consequences
Every new component is styled by us; DESIGN.md is the reference for tokens and patterns. New primitives come from base-ui first; a different kit needs a new ADR.
