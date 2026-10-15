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

- **Branching and deploys (owner decision, 2026-10-06):** until launch, one protected `main` branch (changes only via PR with CI passing); each piece of work on its own branch (`feat/…`, `fix/…`, `docs/…`), deleted after merge. On Vercel's free plan, `main` deploys to the single project that serves as **staging**; PRs get preview URLs. **At launch**, production gets its own Vercel project under the company account; then choose between a `staging` branch (`main` = production, owner's preference) or `main` + release tags.

- **GitHub Pro** (2026-10-07): upgrade for server-side branch protection when a second person gets repo access; until then a local pre-push hook blocks direct pushes to main.

- **Rate-limit cleanup** (2026-10-07): worker job to delete `rate_limits` rows older than a day (sub-project 2).

- **Invite emails** (2026-10-08): invites are copy-once links for now; send them by email through Resend when it's set up (tester stage).

- **Recovery codes** (2026-10-08): self-service MFA recovery codes as an alternative to the platform-admin reset.

## Research
- **Post types worth improving** (2026-10-01): which post types (pages, blog posts, products, custom post types) matter most, so the app can pick sensible scan defaults and suggest which ones to improve.

## Design input (for `/impeccable shape`)
- **Projects home adapts to project count** (2026-10-01, agreed): 1 project → skip the list, land on that project's overview. ~2–12 → cards (domain, 3 scores with deltas, environment badges, alerts, ⋯ menu: scan now, open in WordPress, settings, disconnect, archive). ~13+ → list view by default with a "Needs attention" strip (score drops, disconnected, pending approvals), search, sort (lowest score, most alerts, last scan), filters, bulk "Scan now". Card/list toggle everywhere, remembered per user; same ⋯ menu in both. Later: tags / client grouping, bulk export.
- **Site profile setup flow, seen in Semrush** (2026-10-14, owner's screenshots; revisit when designing the AI fix step, after 2A): a 5-step wizard after entering a site: **Website → Brand profile → Focus areas → Competitors → Additional tools**. We saw steps 1–3 as screenshots; the owner reports **Competitors is auto-populated too** (the tool suggests competitors for the user to review). Step 5 (screenshot): "Set up your tools automatically?" with "Choose what you'd like us to set up for you now. You can manage the rest later from your dashboard." Each tool is a ruled card with a name, one-line description, and a green "Already set up" tag (e.g. Position Tracking, "10 keywords"; Site Audit, already running from step 1). Semrush has many more tools; the pattern is what matters.
  - *Brand profile:* while it works, a checklist (Brand name ✓, Business location ✓, Business description …, Focus areas, Compiling) with typed-out progress text and "Don't close the page, this will take about a minute". Then an editable form: Brand name, Business location, About (a short paragraph written **in the site's language**, e.g. Spanish for streaming.gt, attributing claims to the site: "El sitio indica más de 15 años de experiencia"). Subtitle says why: "This will ensure your recommendations are tailored to the right audience".
  - *Focus areas:* "Choose the areas of your business you want to promote in search engines and AI tools." Editable chips ("Brand priorities": Transmisión en vivo, Fotografía profesional, Video profesional, Producción de podcast, Dron, fotografía y video) with × to remove and "+ Add focus area".
  - *Ideas for us:* crawl once, let AI draft the profile, the user only reviews and edits; store it per project and feed it to the AI fix prompts (tone, language, services, location) so fixes describe what the business actually is (PRODUCT.md); focus areas could weight which pages and issues come first; competitors: suggest them automatically (from the profile and search results) for the user to confirm or edit, and later use them for GEO/AEO comparisons; "additional tools" maps to our setup choices: run the first scan (already done), connect the WordPress plugin, connect Search Console, turn on scheduled re-scans and regression alerts. Each one is opt-in, shows "Already set up" when done, and can be managed later from the project; the user can skip everything and still land on a working project. AI only on paid, owned sites (PRODUCT.md), so the free public scan would not run this. Open: whether the profile is per project or per workspace; how edits are versioned; the profile must be written in the site's language.

## Ideas for later
- **More SEO plugin adapters** (2026-10-01): add full support for SEOPress and The SEO Framework after v1 (v1 supports Yoast, Rank Math, AIOSEO, plus safe mode for the rest). Prioritize by which SEO plugins testers and early customers actually run; the plugin reports it per site.
