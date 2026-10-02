# Notes

Owner's running notes: things to revisit, research, and ideas. Not requirements: when a note turns into a decision, move it into `docs/REQUIREMENTS.md` (or an ADR) and delete it here.

## To revisit
- **Plans and pricing** (2026-10-01): the plan table in REQUIREMENTS.md (task 13) is a placeholder; the owner doesn't think this shape will work as-is. Rework tiers, limits, and prices before launch.

- **Post type selection** (2026-10-01): let the user check or uncheck which post types (pages, blog posts, products, custom post types) are scanned and scored, per project, and suggest which ones are worth improving. Decide whether it goes into v1 after the post-type research below.

## Research
- **What really moves the score** (2026-10-01): which signals actually add value to a site's overall score for Google, ChatGPT, and other search/answer engines. Base scoring weights on it. Do this during the scoring engine design.
- **Post types worth improving** (2026-10-01): which post types (pages, blog posts, products, custom post types) matter most, so the app can pick sensible scan defaults and suggest which ones to improve.

## Design input (for `/impeccable shape`)
- **Projects home like WP Engine / SiteGround** (2026-10-01): projects as cards with a ⋯ menu (scan now, open in WordPress, settings, disconnect, archive). Add a card/list toggle, search, sort (name, lowest score, most alerts, last scan), and filters for agencies with many projects; grouping by client/tags later.

## Ideas for later
- **More SEO plugin adapters** (2026-10-01): add full support for SEOPress and The SEO Framework after v1 (v1 supports Yoast, Rank Math, AIOSEO, plus safe mode for the rest). Prioritize by which SEO plugins testers and early customers actually run; the plugin reports it per site.
