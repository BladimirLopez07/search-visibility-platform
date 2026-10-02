# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack
Decided in architecture (see `docs/ARCHITECTURE.md`, ADRs 0001–0012): Next.js (App Router, React, TypeScript) on Vercel; Supabase (Postgres + Auth); Drizzle; pg-boss worker; PHP WordPress plugin. UI component library not yet chosen (decided in the design step with `pick-ui-library`).

## Users
- **Primary: agencies and freelancers** who manage many client WordPress sites, often with staging and production copies, small teams, and clients who want to see progress. When needs conflict, the design favors their job: see and act across many projects quickly, delegate safely (roles, approvals), and show clients results.
- **Secondary: in-house teams** (a company's developers and marketers working on their own sites) and **small business owners** doing it themselves. They must still succeed, through clear defaults and plain-language guidance, without the product being designed around them.
- **Viewers:** clients and stakeholders with read-only access to scores and progress.
- **Anonymous visitors** who try the public scan before signing up.

## Product Purpose
Scan a website, score it on SEO, AEO (answer engines), and GEO (AI search: ChatGPT, Perplexity, AI Overviews) with transparent checks, write the fixes with AI based on what the business actually is, and push those fixes to the WordPress site with one click, safely. Success: users fix real issues faster than with any report-only tool, scores improve over time, and agencies keep using it monthly (re-scans, regression alerts, new-content assist, progress history). Public subscription SaaS; v1 supports WordPress only.

## Positioning
Two claims, equal weight:
1. **Fix, don't just report.** Tools like Semrush stop at the report; this product pushes the fix to the site (staging first, approvals, verification, rollback from the app or from WordPress).
2. **Ready for AI search.** Scores and fixes cover AEO and GEO (AI crawler access, entity clarity, schema, answer-first content, `llms.txt`), not only classic SEO.

## Operating Context
- Users work in long sessions in the dashboard: reviewing scores and issues, generating fixes, building change sets, approving, promoting from staging to production, rolling back.
- A WordPress plugin connects each site (one-click redirect connect, code fallback). Per project (one live domain): production, staging, and dev **environments**.
- Workspaces with roles: Owner, Admin, Editor, Viewer; optional "production pushes require Admin approval".
- WordPress side: a per-page "[App] changes" panel in the editor and "Revert all" in plugin settings.
- Plans: Free (rule-based scores only, no AI, no push) and paid tiers (AI fixes, push, staging, Search Console). Testing phase uses access codes instead of payments.
- Agencies may have dozens of projects; the projects home needs to stay orderly at that scale (see `docs/NOTES.md` → Design input).

## Capabilities and Constraints
Full scope and acceptance criteria: `docs/REQUIREMENTS.md`. Design-relevant facts:
- **Terminology:** *Project* = one live domain. *Environment* = a WordPress site inside a project (Production / Staging / Dev). *Change set* = a group of fixes pushed together. *Scores* = SEO, AEO, GEO, each 0–100 and traceable to weighted checks. *AI credits* = metered AI usage.
- Scores must always be explainable: every point traces to a check the user can open. Unproven GEO signals are labelled "emerging".
- Content suggestions (FAQ blocks, answer-first summaries, headings) are **copy-only in v1**, shown with a disabled "Auto-apply — coming soon (Gutenberg & Classic)".
- AI only on paid plans and connected (owned) sites. Free users see rule-based fixes.
- English UI, translation-ready; recommendations are written in each site's language.
- Desktop-first, fully responsive.
- **Undecided:** product name (working name "WP Dashboard"), final plans and prices, AI models.

## Brand Commitments
- **Voice:** expert and plain-spoken, like a senior SEO consultant: precise, confident, no hype, no unexplained jargon. To be validated with testers.
- **Feel (owner's references):** calm and uncluttered for long sessions, "not overwhelming"; references named by the owner: Semrush, WP Engine. Projects-as-cards pattern similar to WP Engine / SiteGround.
- No name, logo, or brand assets exist yet.

## Evidence on Hand
None yet: no customers, testimonials, case studies, benchmarks, or usage data. Testing will run on the owner's personal site and sample sites (not certa-pro). Never fabricate customers, testimonials, score improvements, or statistics in UI or marketing copy.

## Product Principles
1. **Every number is explainable.** A score the user can't trace to checks is a score they won't trust.
2. **Safe by default.** Nothing reaches a live site without a human action; staging, approvals, verification, and rollback are first-class, not hidden.
3. **Act, don't just inform.** Every issue leads to a fix: pushable, copyable, or clearly explained.
4. **Built for many sites.** Agency scale (dozens of projects, teams, clients) is the default case.
5. **Calm over clever.** Long sessions need clarity and low noise; urgency is reserved for real regressions.

## Accessibility & Inclusion
WCAG 2.2 AA.
