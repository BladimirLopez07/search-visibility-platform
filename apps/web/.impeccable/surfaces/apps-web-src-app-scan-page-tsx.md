---
version: 1
slug: "apps-web-src-app-scan-page-tsx"
primary_target: "apps/web/src/app/scan/page.tsx"
related_targets: ["apps/web/src/app/scan/[id]/page.tsx","apps/web/src/app/bot/page.tsx"]
---

# 2A public scan surfaces: /scan, /scan/[id] (progress, results signed out / signed in, failed), /bot

- **Mode:** Operate. `/scan` is a tool entry, not a marketing page; `/scan/[id]` is a report; `/bot` is a short reference page (Read inside the same world).
- **Audience/job:** anonymous visitors (often agency staff or a small business owner) checking one site before signing up; signed-in users running a quick check. They arrive with one address and want to know "how ready is it and what do I fix first", in about 30 seconds.
- **Content is fixed** by spec 2A §6 and plan Tasks 17–18 (copy, messages, limits). This brief decides layout, hierarchy, and states only.
- **Names tests depend on (must survive):** label "Website address", button "Scan site", hidden input `name="turnstileToken"`, wrapper `data-turnstile-widget`, Score Band labels "SEO readiness" / "AEO readiness" / "GEO readiness", issue rows `data-testid="issue"`, teaser "N more issues." / "1 more issue.", error "Enter a website address, like example.com.".
- **Owner decisions (2026-10-14):** `/scan` is tool-first (no form sheet); long issue lists use collapsed rows.

## Shared frame

PublicShell: the signed-out home's header (wordmark left; "Sign in" or "Open the app" link right, underlined cobalt), ground background, one centered column max 880px, 16px / 40px side padding, 32px between blocks. Skip link targets `#main`. No sidebar.

## /scan (tool-first)

1. Headline (Headline scale, 1.875rem → 2.25rem at md, balanced, max ~20ch): "How ready is your site for search and AI answers?" with one muted lead line under it (the 10 pages / 30 seconds / every point traceable line).
2. The form sits directly on the ground, no sheet: "Website address" label, field and "Scan site" primary button on one row from sm (button aligned to the field, not the label), stacked below sm with a full-width button. Pending label "Starting…". Turnstile widget under the row, left-aligned; signed-in users see no widget. Form error under the widget in fail text with an icon, `role="alert"`; the field keeps what was typed.
3. "What we check": the home page's three-column ruled row (SEO / AEO / GEO, `dl`, rule above, vertical rules between columns from sm, stacked with rules below sm). Use the updated GEO text (no llms.txt claim).
4. Footnote (caption, muted): public pages only, robots.txt respected, "About our crawler" link to `/bot`.

Focal point is the field. Nothing competes with the primary button on this page.

## /scan/[id]: progress (queued, running)

- PageHeader: "Scanning {host}" + muted line "This takes about 30 seconds. You can keep this page open or come back to this link later."
- One sheet: live status line (`aria-live="polite"`, tabular): queued → "Waiting for a free crawler…", running → "Checked N of M pages" (M shows "…" until known). Under it a 6px progress track (sunken track, ink fill, not cobalt, not status color), width transition 300ms ease-out, none under reduced motion. `role="progressbar"` with the value.
- When done or failed the page re-renders from the server in place (no flash of an empty state). Polling never shows an error to the visitor; a network blip just keeps polling.

## /scan/[id]: results

Order, top to bottom:

1. **PageHeader** "Readiness report: {host}" with a muted meta line: "Scanned N of M pages found" (tabular) · "Scoring v1". When `partial`, add a neutral tag with the clock mark, "Partial scan", and the reason in muted text ("the site was slow or the time limit was reached"). Partial is never warn color.
2. **Readiness scores sheet:** three Score Bands in a ruled three-up row (vertical rules between from sm, stacked with rules below sm), the same row grammar as the home and the Example Report. Under the row, the caption: "Readiness measures what this site controls. It isn't a ranking or a prediction of AI citations."
3. **Issues sheet** ("Top issues" signed out, "Issues" signed in, with a muted tabular count in the header aside, e.g. "12 found"). Ranked as the engine returns them (points to gain).
   - Each issue is one ruled row, edge to edge in the sheet, built on native `<details>/<summary>` (keyboard and screen-reader ready without script). Collapsed row: severity tag (Critical fail / Warning warn / Notice neutral, icon + word), title (14px medium), and a muted meta line: area ("SEO", "AEO", "GEO"), points ("up to +N SEO points"), page count ("4 pages" / "Whole site"), plus a neutral clock "Emerging" tag for emerging checks. A chevron at the right rotates on open (150ms, none under reduced motion).
   - **Blocker issues** (the page cannot be indexed, so it scores 0 in all three areas): the meta line says "Affects all three scores" instead of "up to +N {area} points". Never print the summed number with one area's name.
   - Open row: "Why it matters" (muted body), "How to fix" (ink body, label medium), "Example" (one URL or finding, muted caption, URLs wrap with `break-all`). When `pages` has more than one URL, an "Affected pages" list shows up to 5 URLs plus "and N more" as muted text.
   - Signed out: the 5 rows start open. Signed in: the first 3 rows start open, the rest collapsed.
   - `data-testid="issue"` is on the row element (`details`), one per issue.
   - Zero issues: one muted line in the sheet body ("No issues found on the pages we checked.").
4. **Teaser (signed out, hidden > 0):** the last ruled section of the issues sheet, not a separate card: "N more issues." (medium, tabular) + "Sign in free to see them all." and a small primary "Sign in free" button linking to `/sign-in?next=/scan/{id}`. The server never sends those issues.
5. **"Also worth knowing" sheet** (info lines): a ruled definition list, title on the left (~12rem from sm), finding on the right, muted. No status color: training-bot blocking is information, not a problem.
6. Bottom row: a secondary "Scan another site" link-button to `/scan`.

Signed-in vs signed-out differ only in the issue count, the default-open rule, the heading word, and the teaser. "Add as a project" is 2B; leave no placeholder.

## /scan/[id]: failed

PageHeader "We couldn't scan {host}" with the plain message for the error code (spec §6.1) as the muted line, then a secondary "Try again" link-button to `/scan`. No sheet, no red banner: the message is calm; fail color is not used on this page.

Unknown or expired id: the app's 404.

## /bot

PageHeader "About SVPBot" + one muted lead. Sheet "What it fetches": ruled rows (a `ul` with a hairline between items), not a bulleted list. Sheet "How to block it": one line of instruction and the robots.txt snippet as a ruled sunken code block (JetBrains Mono, allowed here because the content is character-exact, same reason as access codes). The bot name in running text stays in Public Sans, not mono chips. Optional third line: who to contact is out of scope until a contact address exists; do not invent one.

## Responsiveness and accessibility

- Every page works at 360px wide: form stacks, score row stacks, issue meta wraps, URLs break.
- WCAG 2.2 AA, axe clean except the third-party Turnstile iframe. Headings in order (h1 page, h2 sheets, issue titles are the `summary` text, not headings, so the outline stays short). Focus outline on summaries. Score Bands always show number + word.
- Status color only in tags and Score Bands. Cobalt only on links, buttons, focus. No shadows. Tabular numerals on counts, scores, points.

## Anti-goals

Gauges or circular score dials, a hero illustration, a "grade" letter, red banners for failed scans, cobalt progress bars, a pricing upsell on the report, any claim of rankings or AI citations, fabricated example data on real reports.

## Build notes (for Task 18)

- The core `Issue` type has no blocker flag. Add `blocker: boolean` to `Issue` in `packages/core/src/scoring/types.ts`, set it in the engine where blocker issues are built, and cover it in the engine test (small change; plan Task 18 builds on it).
- The home page's "what we check" row and the results score row share one layout; extract a tiny shared component only if it stays simpler than two copies.
