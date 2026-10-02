# Brief: Project overview

- **Status:** confirmed by owner (2026-10-02)
- **Mode:** Operate. Inherits the app's visual direction (see `projects-home.md` §3).

## 1. Job
An Editor/Admin opens one site to decide what to fix next and check its health. Viewers get the simplified progress version.

## 2. Project top bar (all project pages)
Domain; Production / Staging / Dev switcher (Production default) with connection dots; "Last scan 2h ago · Next: Monday"; **Scan now**; pending sign-offs badge. Promotion note when relevant: "3 changes on Staging aren't in Production yet → Review & promote". Tabs: Overview · Issues · Pages · Change sets · New content · Business Profile · Settings.

## 3. First view, top to bottom
1. **Top fixes by impact (lead):** 5 highest-value fixes ("Add Organization schema · +9 GEO · 1 page"), each with Generate fix (AI, shows credit cost) or View fix (rule-based) + Add to change set; summary "Fix these 5 to gain ~18 points".
2. **Three scores** as band chips with delta since last scan; each opens its checks breakdown (passed / failed / emerging, each linking to its issue).
3. **Score history:** one compact chart of all three, with push markers ("12 changes applied") and "Scoring updated" markers.
4. **Issues by severity:** critical / warning / notice counts linking into filtered Issues.
5. **Search Console panel:** 28-day clicks, impressions, CTR, avg position vs previous period; top 5 queries and pages. Not connected → quiet "Connect Search Console" card (locked + upgrade hint on Free).

## 4. States
First scan running (progress + what's being checked, not an empty dashboard); Staging selected (visible STAGING tag in top bar); Free plan (rule-based templates, Generate fix / Add to change set locked with one upgrade hint); disconnected environment (banner + Reconnect, scores "last known"); out of AI credits (Generate fix disabled + credit status + top-up/upgrade link); Viewer (scores, history, Recently fixed, Search Console; no actions).

## 5. Not here
Detailed issue tables (Issues tab), per-page detail (Pages tab). Overview is for deciding; tabs are for working.
