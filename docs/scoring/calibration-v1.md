# Calibration: rules v1

**Date:** 2026-10-14. **Rules:** v1 (still "v1" after tuning: no testers yet, so no stored results to keep explainable).
**Method:** `pnpm --filter @svp/crawler scan <site>` (10 pages, 25 s budget, robots.txt respected, user agent SVPBot) on sites grouped by the owner; findings spot-checked against the live HTML; the owner's site (streaming.gt) compared with a free Semrush Site Audit.

## Sites and scores

Before = first run on rules as built. After = final run with every fix below. Groups were chosen by the owner.

| Group | Site | Platform | Before (SEO / AEO / GEO) | After (SEO / AEO / GEO) | Pages |
|---|---|---|---|---|---|
| Strong | wordpress.org | WordPress | 95 / 63 / 78 | 95 / 74 / 89 | 10 |
| Strong | yoast.com | WordPress | 96 / 94 / 98 | 99 / 94 / 99 | 10 |
| Strong | kinsta.com | WordPress | 92 / 94 / 84 | 97 / 92 / 84 | 10 |
| Strong | wpbeginner.com | WordPress | 92 / 77 / 100 (1 page) | 97 / 94 / 98 | 7 (partial: ~4 s per page) |
| Strong | wpengine.com | WordPress | 92 / 80 / 87 | 95 / 95 / 85 | 10 |
| Strong | smashingmagazine.com | static | 94 / 60 / 72 | 92 / 75 / 78 | 10 |
| Strong | developer.mozilla.org | custom | 94 / 54 / 80 | 98 / 69 / 78 | 10 |
| Strong | ahrefs.com | custom | 90 / 61 / 84 | 93 / 77 / 92 | 10 |
| Ordinary | rmcad.edu | WordPress | 98 / 74 / 86 | 98 / 94 / 84 | 10 |
| Ordinary | gt.grsenlinea.com | Shopify | 91 / 67 / 66 | 91 / 78 / 77 | 10 |
| Ordinary | imaginagt.online | one-page site | 92 / 88 / 80 | 92 / 88 / 80 | 1 (the site has one page) |
| Ordinary | flordefred.com | WordPress | 90 / 56 / 69 | 91 / 76 / 79 | 10 |
| Ordinary (owner) | streaming.gt | WordPress (Divi, Yoast) | 83 / 61 / 74 | 83 / 65 / 74 | 10 |
| Weak | wab.com.gt | WordPress | 82 / 67 / 74 | 87 / 83 / 80 | 10 |
| Weak | bigredes.com | WordPress | 87 / 59 / 67 | 96 / 86 / 78 | 10 |
| Ordinary | herrerallerandi.com | — | blocked (403) | blocked (403) | 0 |
| Ordinary | magnetica.shop | WooCommerce | blocked (403) | blocked (403) | 0 |
| Weak | weaversolutionsgt.com | — | blocked (403) | blocked (403) | 0 |

Second batch of weak candidates (owner, 2026-10-14): novaaesthetics.com scored 95 / 81 / 100 (10 pages; small, real findings: 202-character meta descriptions, heading skips, few question headings), so our scan doesn't confirm it as weak. akeso.org, eastatlanticmedical.com, and visionwer.com were blocked (403).

Group averages after tuning: strong 95.8 / 83.8 / 87.9; ordinary 91.0 / 80.2 / 78.8; weak 91.5 / 84.5 / 79.0.

**Reading:** strong sites now lead ordinary ones on all three scores. The two weak sites don't score lower than ordinary ones, for explainable reasons: bigredes.com was picked as weak for being slow (JavaScript effects), and speed isn't measured in v1 (Core Web Vitals arrive with PageSpeed); wab.com.gt's real problems (no meta descriptions on 9 of 10 pages, no H1 on 5, 192-character titles) are all reported but only move SEO to 87 (see open items). rmcad.edu (owner: ordinary) scores like a strong site; it is a large, well-maintained university site.

## False positives found and fixed

Each fix has a test that pins the corrected behavior.

| # | Problem (where seen) | Fix | Commit |
|---|---|---|---|
| 1 | Yoast sets `og:type="article"` on every WordPress page, so listing and service pages got "Article without an author" (streaming.gt). | Structured data that names the page type wins over `og:type`; without structured data, `og:type="article"` counts only with a publish date. | fe60013, 6f4fe37 |
| 2 | Short pages (video posts) were told their text "may depend on JavaScript" and that AI crawlers "can't see" it (streaming.gt). | Neutral titles ("Little text for answer engines to use", "Little text AI crawlers can read"); the explanation covers both causes. | fe60013 |
| 3 | Two 5 MB child sitemaps used up the 25 s budget before any page was fetched; the homepage was then "not in the sitemap" because that part was never read (wpbeginner.com: 1 page). | Child sitemaps read in parallel with a 5 s limit; a page not found in a partly read sitemap is "unknown", not "missing". | 556d981 |
| 4 | Blog navigation is mostly category links, so the sample was mostly archive pages, which then failed content-depth checks (wpbeginner.com GEO 70). | Content pages are sampled before listing pages; content-depth checks (question headings, short answers, lists, FAQ markup, facts, sources, dates) don't apply to listing pages (archive URL patterns or `CollectionPage`). | 556d981 |
| 5 | "Answers aren't up front" fired on nearly every page because the paragraph after a heading sits in a different wrapper (MDN, Divi, page builders). | Answer paragraph found in reading order up to the next heading, not only among siblings. | 80976c5 |
| 6 | Cloudflare's email-protection link `/cdn-cgi/l/email-protection` was crawled as a page and reported as "Page doesn't load" (bigredes.com). | `/cdn-cgi/`, `/wp-admin/`, `/wp-json/`, and feeds are never crawled or link-checked. | 80976c5 |
| 7 | Spanish question headings without "?" ("Cómo elegir…") weren't recognized. | Spanish question openers added. | 5314905 |
| 8 | Service, contact, and product pages got "No visible date" (bigredes.com, grsenlinea.com). | Dates are expected on articles only ("Article without a date"). | 6f4fe37 |
| 9 | Shopify `/collections/…` and WooCommerce category pages were treated as content pages (grsenlinea.com). | Store category and shop index pages are listing pages. | 6f4fe37 |

Spot-checks that held up (true positives): broken `/inicio` link and 7 H1s on streaming.gt (Semrush found both); 192-character titles and missing H1s on wab.com.gt; missing Organization data on wab.com.gt and MDN; heading-level skips on Divi sites.

## Comparison with Semrush (streaming.gt)

Semrush Site Audit, free plan, 2026-10-14: Site Health 90, AI Search Health 89. Its 10 "pages" were mostly sitemap files, robots.txt, llms.txt, a redirect, and a 404; only the homepage was a full page check. Ours: 10 HTML pages of 40 found; SEO 83, AEO 65, GEO 74.

| | Semrush | Rules v1 |
|---|---|---|
| Both found | Broken internal link `/inicio` (404); multiple H1s on the homepage | Same |
| Semrush only | Broken external link and image; low text-to-HTML ratio; HSTS missing on 2 subdomains; a page with one incoming link | Not in v1 (see `docs/NOTES.md`) |
| Ours only | — | Short video posts; missing meta descriptions (8 pages); no short answer after headings; heading skips; titles over 65 characters; mostly on pages Semrush didn't open |
| llms.txt | Notice ("not found") | Info only (Google ignores it) |

## Known limitations still open

- **Firewalls block SVPBot.** 6 of 22 sites: two behind Cloudflare bot protection, and four on the same SiteGround server (35.215.66.252), whose anti-bot system refuses unknown crawlers. All of them answer 403 to our crawler and 200 to browsers. SiteGround is common for WordPress agencies in the region, so this will hit real users. Owner decision (2026-10-14): stay an honest, named bot. The scan now reports `blocked_by_site` and tells the owner to allow SVPBot (16a8675); connected sites will scan through the plugin (2B); apply to Cloudflare Verified Bots at launch (`docs/NOTES.md`).
- **SEO scores bunch high (83–99).** Infrastructure checks (HTTPS, viewport, language, sitemap, canonical, status) pass on almost every WordPress site, so content-level SEO problems move the score only a few points. The issue list is accurate; the number discriminates weakly. Owner decision (2026-10-14): keep v1 weights; revisit with tester data, more owner-picked weak sites, and the owner's planned fictional site with known, planted problems.
- **Speed isn't measured** (Core Web Vitals come with the PageSpeed integration).
- **Slow sites get partial samples** (wpbeginner.com: 7 of 10 pages at ~4 s per page).
- **AEO "answer first" and "question headings" are heuristics** (tier "likely"); they now behave sensibly on English and Spanish pages but remain the least certain checks.
- Not in v1: broken external links/images, HSTS, orphan pages, redirect chains, hreflang, duplicate content across the whole site.
