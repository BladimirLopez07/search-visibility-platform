# Notes

Owner's running notes: things to revisit, research, and ideas. Not requirements: when a note turns into a decision, move it into `docs/REQUIREMENTS.md` (or an ADR) and delete it here.

## To revisit
- **Plans and pricing** (2026-10-01): the plan table in REQUIREMENTS.md (task 13) is a placeholder; the owner doesn't think this shape will work as-is. Rework tiers, limits, and prices before launch.

- **Post type selection** (2026-10-01): let the user check or uncheck which post types (pages, blog posts, products, custom post types) are scanned and scored, per project, and suggest which ones are worth improving. Decide whether it goes into v1 after the post-type research below.

- **Encryption keys by stage (owner decision, 2026-10-06):**
  - **Local:** `LOCAL_MASTER_KEY` (ADR-0013), as now.
  - **Staging while only the owner's personal WordPress site is connected** (a test site with no real data): the same env master key may be set in Vercel/Railway settings. This needs a short ADR amending ADR-0013 and a one-line change in `createKeyWrapperFromEnv` (allow `APP_STAGE=staging`) when staging is first deployed.
  - **Hard gate: before inviting any outside tester, staging must use Google Cloud KMS** (SETUP.md §2). Production always uses KMS.
  - Not Supabase Vault: it decrypts inside the database, so a database leak would expose the secrets.

- **Owner role protection (security review, 2026-10-06), required in Plan 1B:** RLS lets workspace Admins insert/update `workspace_members` and `invitations` with any role, so at the database level an Admin could make themselves Owner or remove the Owner. Before the members/invites UI ships: only Owners may grant or remove `owner` (policy or trigger), matching server-side checks, and tests.

- **Branching and deploys (owner decision, 2026-10-06):** until launch, one protected `main` branch (changes only via PR with CI passing); each piece of work on its own branch (`feat/…`, `fix/…`, `docs/…`), deleted after merge. On Vercel's free plan, `main` deploys to the single project that serves as **staging**; PRs get preview URLs. **At launch**, production gets its own Vercel project under the company account; then choose between a `staging` branch (`main` = production, owner's preference) or `main` + release tags.

- **GitHub Pro** (2026-10-07): upgrade for server-side branch protection when a second person gets repo access; until then a local pre-push hook blocks direct pushes to main.

- **Rate-limit cleanup** (2026-10-07): worker job to delete `rate_limits` rows older than a day (sub-project 2).

- **Content-Security-Policy** (2026-10-07): add a CSP header before launch (SECURITY.md checklist).

- **MFA recovery** (2026-10-07): the security screen tells users to contact support if they lose their authenticator app. Decide the support channel and the admin reset process (recovery codes or a platform-admin reset) before outside testers.

## Research
- **What really moves the score** (2026-10-01): which signals actually add value to a site's overall score for Google, ChatGPT, and other search/answer engines. Base scoring weights on it. Do this during the scoring engine design.
- **Post types worth improving** (2026-10-01): which post types (pages, blog posts, products, custom post types) matter most, so the app can pick sensible scan defaults and suggest which ones to improve.

## Design input (for `/impeccable shape`)
- **Projects home adapts to project count** (2026-10-01, agreed): 1 project → skip the list, land on that project's overview. ~2–12 → cards (domain, 3 scores with deltas, environment badges, alerts, ⋯ menu: scan now, open in WordPress, settings, disconnect, archive). ~13+ → list view by default with a "Needs attention" strip (score drops, disconnected, pending approvals), search, sort (lowest score, most alerts, last scan), filters, bulk "Scan now". Card/list toggle everywhere, remembered per user; same ⋯ menu in both. Later: tags / client grouping, bulk export.

## Ideas for later
- **More SEO plugin adapters** (2026-10-01): add full support for SEOPress and The SEO Framework after v1 (v1 supports Yoast, Rank Math, AIOSEO, plus safe mode for the rest). Prioritize by which SEO plugins testers and early customers actually run; the plugin reports it per site.
