# Brief: Change sets

- **Status:** confirmed by owner (2026-10-02)
- **Mode:** Operate. Inherits the app's visual direction (see `projects-home.md` §3).

## 1. Job
Turn reviewed fixes into real changes on a site, safely. Editors prepare and submit; Admins sign off production; anyone permitted verifies, promotes, rolls back. "Push with one click" and "safe by default" must feel trustworthy here.

## 2. Draft (cart model)
- One open draft per environment, filled by "Add to change set"; count badge in the project top bar ("Draft · 23 changes").
- Draft view: changes grouped by page, each a before → after diff (text diff for title/meta, formatted diff for schema, thumbnail + alt text for images).
- Remove, edit value, or move items to a new change set.
- Submit: name (pre-filled suggestion, e.g. "Meta descriptions · 14 pages") + optional note.

## 3. Applying
- Staging/Dev: Editors apply directly.
- Production: if approval required → Awaiting sign-off (surfaces in Admins' needs-attention tags); Admin reviews diffs → Sign off (optional comment) or Reject (reason required).
- Confirmation summary before running: "Apply 23 changes to **Production** (domain.com)? 14 pages · Rollback available anytime". Production named in words, not only color.
- Live per-change progress: sending → applied → verified (re-fetched live) or "applied, not visible yet — cache purged, rechecking…".

## 4. Results and history
- Status line: Draft → Awaiting sign-off → Applying → Applied → Verified (or Partially failed / Failed with per-change reason).
- Timeline: created by, signed off by, applied at, verification results.
- Promote: applied on Staging → "Promote to Production" (linked change set, same approval rule).
- Rollback: whole set or single change; edited-since warning ("changed in WordPress after our push — overwrite?"); reverted changes stamped "Reverted" and kept; WordPress-side rollbacks appear here ("Reverted in WordPress by Ana").
- Change sets tab: filter by status and environment; "Awaiting sign-off" pinned for Admins.

## 5. States
Plugin unreachable (retrying with next-try time, up to 24h, then failed with reason); plugin too old for an operation (held + "Update the plugin"); Free plan (draft allowed, apply locked with an inviting upgrade prompt: the main upgrade moment); Viewer (applied/verified history only); empty draft ("No changes yet — add fixes from Issues or Top fixes").

## 6. Not here
Generating/editing AI suggestions in depth (Issues panel). This screen reviews, approves, applies, and undoes.
