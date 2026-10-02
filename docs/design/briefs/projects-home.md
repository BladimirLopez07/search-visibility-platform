# Brief: Projects home

- **Status:** confirmed by owner (2026-10-01)
- **Mode:** Operate
- **Visual direction:** The Inspection Report, calm finish (applies to the whole app). Seed key `6b74b7d7`. References: `design-references/` (local only; Rankly, RankPilot, Semrush empty home): calibrate calm/light/airy finish, not identity.

## 1. Job and audience
Agencies/freelancers at the start of a work session with 10–50+ client sites. First question: "what needs me today?", then "how is everything doing?". A working screen, not a showcase.

## 2. Outcome
Within seconds: which sites need action and why, and a direct jump into that work. Every score opens into the checks behind it; actions are real ("Review 4 pending changes", "Reconnect staging").

## 3. Direction
- Light ground, generous space, soft neutrals, one accent color for actions. Status colors (pass / warning / fail) only on status tags and score bands, never decorative. Cards drawn with 1px borders, almost no shadow.
- Inspection ideas carry structure, not costume: each site card is an inspection summary (domain, environment boxes Prod/Stg/Dev with connection status, SEO/AEO/GEO in fixed bands 0–49 / 50–79 / 80–100, open items by severity). Needs-attention items are tags on the card.
- Signature interaction: hover/click a score → breakdown of the checks behind it ("GEO 54: 6 passed, 3 failed, 1 emerging").
- Keyboard triage: J/K moves between sites needing attention.
- Raises kept from declined challengers: one stepped score band ramp is the only score color system; nothing disappears, it cancels (reverted changes stamped and kept); next attention item one keystroke away; grid built from 1px rules; index entries weighted by outstanding work.

## 4. Layout by project count
- 0 projects: "Scan your site" field front and center (instant scores, no plugin) → "Connect WordPress to fix these". Reference: Semrush empty home (`design-references/semrush-empty-home.png`): one centered headline + one URL field + one action, everything else quiet. Keep that focus; skip its decorative wave background.
- 1 project: skip this screen; land on the project overview.
- 2–12: "Needs attention" strip (e.g. "3 score drops · 2 disconnected · 4 awaiting sign-off", each a filter) → card grid (3 across desktop) → "Add a project" card.
- 13+: same strip → list view by default (domain, environment dots, 3 scores, attention tag, ⋯).
- Always: search; filter tabs (All / Needs attention / Healthy / Disconnected); sort (lowest score, most alerts, last scan, name); card/list toggle remembered per user; bulk select + "Scan now" in list; same ⋯ menu in both views (Scan now, Open in WordPress, Project settings, Disconnect, Archive).

## 5. States and ranges
Loading skeletons; scan-in-progress line on card; first scan pending; disconnected (red tag + Reconnect); scan incomplete (warning, no drop alerts); Free plan (locked AI/push, quiet upgrade hint); Viewer (simplified progress view: scores, trend, recently fixed, no actions); empty search/filter. Domains up to ~40 chars (truncate), 0–3 environments, scores 0–100 or "—", up to 99+ open items.

## 6. Responsive and accessibility
Desktop-first; grid 3 → 2 → 1; list rows collapse to domain + worst score + tag on phones. WCAG 2.2 AA: status never by color alone, full keyboard support, visible focus.

## 7. Not here / open
- Not here: traffic/keyword/revenue KPIs (no such data in v1; Search Console totals live on the project overview); big decorative charts; "Welcome back" header.
- Open: fonts and exact accent (decided at build, recorded in DESIGN.md); score display as band chips (recommended, easier to compare across many sites) vs circles (from references): test both.
