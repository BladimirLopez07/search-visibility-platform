# Brief: Issues + page detail

- **Status:** confirmed by owner (2026-10-02)
- **Mode:** Operate. Inherits the app's visual direction (see `projects-home.md` §3).

## 1. Job
An Editor works through problems: picks what to fix, reviews/edits suggested values, adds them to a change set. Long, repetitive sessions: speed and keyboard flow matter.

## 2. Issues tab (grouped by issue type)
- Row: issue name, score type (SEO/AEO/GEO), severity tag, pages affected, points to gain, status (Open / Fix drafted / In change set / Applied / Ignored).
- Default sort: points to gain (same ranking as overview "Top fixes").
- Filters: score type, severity, status, page type. "By page" toggle for page-by-page cleanup.
- Expand: why it matters (2–3 plain sentences), how it's fixed, affected pages with checkboxes.
- Bulk actions on selected pages: Generate fixes (shows AI credit cost first), Add to change set, Ignore (requires reason).

## 3. Detail side panel (right; list stays visible; J/K next/previous)
- Header: URL, page type, editor/builder, SEO plugin, last crawl, page's three scores.
- Current vs suggested per field: title, meta description, canonical, robots, OG, schema (formatted, validated JSON-LD), alt text per image (thumbnail). Inline editable with live checks ("58 / 60 characters"); Accept / Dismiss.
- Search-result preview for title + description.
- Content suggestions (FAQ, answer-first summary, headings): Copy + disabled "Auto-apply — coming soon (Gutenberg & Classic)".
- Safe-mode notice when an unsupported SEO plugin is active; other fixes stay available.
- Page change history; reverted items stamped and kept.
- "Open full view" for more room.

## 4. States
Generating (per-field progress, streamed); AI output rejected ("Couldn't generate a valid value", no credit charged); Free plan (rule-based only, Generate locked); field edited in WordPress since scan (warning + refresh); Viewer (no Issues access); no issues (calm "No open issues" + last scan, not a celebration); empty filter (clear filters).

## 5. Not here
Pushing to the site. The panel only adds to a change set; applying happens in Change sets so review, approval, and verification live in one place.
