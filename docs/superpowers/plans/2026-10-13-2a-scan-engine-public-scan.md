# 2A: Scan Engine and Public Scan — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (or superpowers:subagent-driven-development) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Anyone can enter a website address, pass a captcha, and within ~30 seconds see SEO, AEO, and GEO **readiness** scores for up to 10 pages, with the top issues explained, on a private result link kept 30 days. Built on a safe crawler and a pure, versioned scoring engine that sub-project 2B reuses for project scans.

**Architecture:** `packages/crawler` (new) fetches pages through an SSRF guard (pinned DNS, private ranges refused, every redirect re-checked) and turns HTML into compact **facts**. `packages/core/src/scoring` is a pure function `score(siteFacts, pageFacts, RULES_V1) → ScanResult`; the rules are a versioned folder of typed checks. The web app validates the request (Turnstile, URL, rate limits, 1-hour reuse), stores a `public_scans` row, and queues a pg-boss job; the worker crawls, scores, stores, and reports progress, which the result page polls.

**Tech Stack:** undici, cheerio, robots-parser, ipaddr.js, pg-boss 12, Drizzle + Postgres, Next.js 16 server actions, Cloudflare Turnstile, Zod 4, Vitest, Playwright + axe.

**Spec:** `docs/superpowers/specs/2026-10-13-2a-scan-engine-public-scan-design.md` (owner decisions §1, checks §5).

**Conventions:** feature folders (ADR-0015), scale rules (ADR-0016; `packages/db/src/indexes.test.ts` must stay green). Work on branch `feat/2a-scan-engine`. Commit messages and PR text carry **no AI attribution**.

**Model checkpoints (owner preference):** execute on **Sonnet**. Tasks 16 (screen shaping), 22 (calibration), 23 (design pass), and 24 (security review) start with a **STOP** for a switch to **Opus**; after Task 16, switch back to Sonnet for Tasks 17–21.

**Local-only loopback rule (used by tests):** the crawler refuses loopback addresses unless `allowLoopbackPorts` is non-empty. The web app and worker fill it **only** when `APP_STAGE=local` and `SCAN_ALLOW_LOOPBACK_PORTS` is set (e.g. `4555`, the e2e fixture site). Staging and production never set it.

---

## File structure

```
packages/core/src/public-scans/rules.ts            NEW  origin normalization, limits, queue names, error codes
packages/core/src/public-scans/rules.test.ts        NEW
packages/core/src/scoring/facts.ts                  NEW  SiteFacts, PageFacts, bot lists
packages/core/src/scoring/types.ts                  NEW  Check, Outcome, Rules, ScanResult, Issue
packages/core/src/scoring/urls.ts (+ .test.ts)      NEW  urlKey(), sameSite()
packages/core/src/scoring/engine.ts (+ .test.ts)    NEW  score()
packages/core/src/scoring/fixtures.ts               NEW  makeSite(), makePage() for tests (export "@svp/core/testing")
packages/core/src/scoring/rules-v1/{helpers,seo,aeo,geo,index}.ts   NEW  the grading rules (owner edits here)
packages/core/src/scoring/rules-v1/rules.test.ts    NEW
packages/core/src/index.ts, package.json            exports
packages/crawler/  (NEW package @svp/crawler)
  src/guard.ts, fetch.ts, urls.ts, robots.ts, sitemap.ts, extract.ts, crawl.ts, cli.ts, index.ts
  test/server.ts, fixture-site.ts, fixtures/site/*, *.test.ts
packages/db/src/public-scans/{schema,service}.ts (+ service.test.ts)  NEW
packages/db/src/schema.ts, index.ts, scripts/e2e-clear-scans.ts, package.json
packages/db/migrations/0007_public_scans.sql        generated
apps/worker/src/jobs/{public-scan,public-scan-maintenance}.ts (+ tests)  NEW
apps/worker/src/index.ts, package.json
apps/web/src/server/{env,request,turnstile,queue}.ts
apps/web/src/lib/csp.ts, next.config.ts
apps/web/src/components/shell/public-shell.tsx      NEW
apps/web/src/app/scan/{page,actions,messages,scan-form,turnstile-widget}.ts(x)   NEW
apps/web/src/app/scan/[id]/{page,scan-progress,scan-results}.tsx                 NEW
apps/web/src/app/api/public-scans/[id]/route.ts     NEW
apps/web/src/app/bot/page.tsx                       NEW
apps/web/src/app/page.tsx                           link to /scan, GEO copy
apps/web/test/{env,csp,turnstile,scan-messages,health}.test.ts
apps/web/e2e/{global-setup,public-scan.spec,helpers}.ts, playwright.config.ts
.env.example, .github/workflows/ci.yml, turbo.json
docs: ARCHITECTURE (code map, public_scans), SECURITY, SETUP, spec touch-ups, docs/scoring/calibration-v1.md
```

---

### Task 1: Branch and dependencies

- [ ] **Step 1: Branch and local database**

```bash
git checkout main && git pull && git checkout -b feat/2a-scan-engine
pnpm db:start   # Docker Desktop must be running
```

- [ ] **Step 2: Create the crawler package skeleton**

```bash
mkdir -p packages/crawler/src packages/crawler/test/fixtures/site/blog
```

`packages/crawler/package.json`:

```json
{
  "name": "@svp/crawler",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "exports": {
    ".": "./src/index.ts"
  },
  "scripts": {
    "scan": "tsx src/cli.ts",
    "test": "vitest run",
    "typecheck": "tsc --noEmit"
  },
  "dependencies": {
    "@svp/core": "workspace:*"
  }
}
```

`packages/crawler/tsconfig.json`:

```json
{ "extends": "../../tsconfig.base.json", "include": ["src", "test"] }
```

`packages/crawler/src/index.ts` (filled in later tasks):

```ts
// Safe fetching and HTML → facts (ADR-0010). Knows nothing about scores.
export {};
```

- [ ] **Step 3: Install dependencies**

```bash
pnpm --filter @svp/crawler add undici cheerio robots-parser ipaddr.js
pnpm --filter @svp/crawler add -D @types/node tsx vitest
pnpm --filter @svp/worker add @svp/db@workspace:* @svp/crawler@workspace:*
pnpm --filter @svp/web add pg-boss
pnpm install
```

Expected: no errors; `pnpm-lock.yaml` updated. If pnpm asks to approve a build script for a new package, stop and ask the owner (none of these four need one).

- [ ] **Step 4: Commit**

```bash
git add packages/crawler apps/worker/package.json apps/web/package.json pnpm-lock.yaml
git commit -m "chore: crawler package skeleton and scan dependencies"
```

---

### Task 2: Core — public scan rules

**Files:** Create `packages/core/src/public-scans/rules.ts`, `packages/core/src/public-scans/rules.test.ts`; modify `packages/core/src/index.ts`

- [ ] **Step 1: Failing tests** `packages/core/src/public-scans/rules.test.ts`

```ts
import { describe, expect, it } from "vitest";
import { isPublicScanError, isPublicScanExpired, loopbackPortsFromEnv, normalizeScanOrigin } from "./rules";

describe("normalizeScanOrigin()", () => {
  it("adds https when missing and keeps only the origin", () => {
    expect(normalizeScanOrigin("example.com")).toBe("https://example.com");
    expect(normalizeScanOrigin("  HTTP://Example.COM/about?x=1#top ")).toBe("http://example.com");
    expect(normalizeScanOrigin("https://www.example.co.uk:443/")).toBe("https://www.example.co.uk");
  });

  it("refuses anything that can't be a public website", () => {
    const bad = [
      "",
      "ftp://example.com",
      "javascript:alert(1)",
      "https://user:pw@example.com",
      "http://127.0.0.1",
      "http://2130706433",
      "http://0x7f.1",
      "http://[::1]",
      "http://localhost",
      "http://intranet",
      "https://example.com:8443",
      `https://${"a".repeat(250)}.com`,
      "x".repeat(3000),
    ];
    for (const input of bad) expect(normalizeScanOrigin(input), input).toBeNull();
  });

  it("allows localhost only on listed ports (local and CI)", () => {
    expect(normalizeScanOrigin("http://localhost:4555")).toBeNull();
    expect(normalizeScanOrigin("http://localhost:4555", { allowLoopbackPorts: [4555] })).toBe("http://localhost:4555");
    expect(normalizeScanOrigin("http://localhost:4556", { allowLoopbackPorts: [4555] })).toBeNull();
  });
});

describe("loopbackPortsFromEnv()", () => {
  it("reads ports only in the local stage", () => {
    expect(loopbackPortsFromEnv("local", "4555, 4556,x,70000")).toEqual([4555, 4556]);
    expect(loopbackPortsFromEnv("staging", "4555")).toEqual([]);
    expect(loopbackPortsFromEnv(undefined, "4555")).toEqual([]);
    expect(loopbackPortsFromEnv("local", undefined)).toEqual([]);
  });
});

describe("isPublicScanError() and isPublicScanExpired()", () => {
  it("recognizes error codes", () => {
    expect(isPublicScanError("timeout")).toBe(true);
    expect(isPublicScanError("nope")).toBe(false);
  });
  it("expires results after 30 days", () => {
    const now = new Date("2026-10-31T00:00:00Z");
    expect(isPublicScanExpired(new Date("2026-10-02T00:00:00Z"), now)).toBe(false);
    expect(isPublicScanExpired(new Date("2026-09-30T00:00:00Z"), now)).toBe(true);
  });
});
```

Run `pnpm --filter @svp/core test` → FAIL (module missing).

- [ ] **Step 2: Implement** `packages/core/src/public-scans/rules.ts`

```ts
/** Public (anonymous) light scans: REQUIREMENTS task 2, spec 2A §6. */
/** Our crawler's robots.txt user-agent token. Site owners block us with "User-agent: SVPBot". */
export const CRAWLER_BOT = "SVPBot";
export const PUBLIC_SCAN_QUEUE = "public-scan";
export const PUBLIC_SCAN_MAINTENANCE_QUEUE = "public-scan-maintenance";
export const PUBLIC_SCAN_PAGE_CAP = 10;
/** Crawl time budget; keeps a public scan under ~30 s end to end. */
export const PUBLIC_SCAN_BUDGET_MS = 25_000;
export const PUBLIC_SCAN_RETENTION_DAYS = 30;
export const PUBLIC_SCAN_REUSE_MINUTES = 60;
export const PUBLIC_SCAN_STUCK_MINUTES = 3;

export const PUBLIC_SCAN_ERRORS = ["unreachable", "blocked_address", "robots_disallowed", "not_html", "timeout", "internal"] as const;
export type PublicScanError = (typeof PUBLIC_SCAN_ERRORS)[number];
export const isPublicScanError = (value: string): value is PublicScanError => (PUBLIC_SCAN_ERRORS as readonly string[]).includes(value);

export const isPublicScanExpired = (createdAt: Date, now: Date = new Date()) =>
  now.getTime() - createdAt.getTime() > PUBLIC_SCAN_RETENTION_DAYS * 86_400_000;

export type OriginOptions = { allowLoopbackPorts?: readonly number[] };

const IPV4_LITERAL = /^\d{1,3}(?:\.\d{1,3}){3}$/;

/**
 * What a visitor typed → the origin we scan ("https://example.com"), or null when it can't be a public website.
 * The URL parser turns decimal, octal, and hex IPv4 forms into dotted IPv4, so one literal check covers them.
 */
export function normalizeScanOrigin(input: string, opts: OriginOptions = {}): string | null {
  const raw = input.trim();
  if (!raw || raw.length > 2048) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  const host = url.hostname.toLowerCase();
  if (!host || host.length > 253 || host.startsWith("[") || IPV4_LITERAL.test(host)) return null;
  if (host === "localhost") {
    return url.port && opts.allowLoopbackPorts?.includes(Number(url.port)) ? url.origin : null;
  }
  if (url.port || !host.includes(".")) return null;
  return url.origin;
}

/** Loopback scanning is for local development and CI only (e2e fixture site). */
export function loopbackPortsFromEnv(stage: string | undefined, value: string | undefined): number[] {
  if (stage !== "local" || !value) return [];
  return value
    .split(",")
    .map((p) => Number(p.trim()))
    .filter((p) => Number.isInteger(p) && p > 0 && p < 65_536);
}
```

Append to `packages/core/src/index.ts`:

```ts
export * from "./public-scans/rules";
```

- [ ] **Step 3: Verify and commit**

```bash
pnpm --filter @svp/core test && (cd packages/core && npx tsc --noEmit)
git add packages/core && git commit -m "feat(core): public scan origin rules, limits, and error codes"
```

Expected: all core tests PASS.

---

### Task 3: Core — facts, result types, URL helpers, test fixtures

**Files:** Create `packages/core/src/scoring/{facts,types,urls,urls.test,fixtures}.ts`; modify `packages/core/src/index.ts`, `packages/core/package.json`

- [ ] **Step 1: Failing test** `packages/core/src/scoring/urls.test.ts`

```ts
import { describe, expect, it } from "vitest";
import { sameSite, urlKey } from "./urls";

describe("urlKey()", () => {
  it("ignores scheme, www, fragment, and a trailing slash, but keeps the query and port", () => {
    expect(urlKey("https://www.Example.com/about/#team")).toBe(urlKey("http://example.com/about"));
    expect(urlKey("https://example.com/")).toBe("example.com/");
    expect(urlKey("https://example.com/a?x=1")).toBe("example.com/a?x=1");
    expect(urlKey("http://localhost:4555/a/")).toBe("localhost:4555/a");
  });
});

describe("sameSite()", () => {
  it("treats www and the apex as one site", () => {
    expect(sameSite("https://www.example.com/a", "https://example.com/")).toBe(true);
    expect(sameSite("https://blog.example.com/", "https://example.com/")).toBe(false);
    expect(sameSite("not a url", "https://example.com/")).toBe(false);
  });
});
```

Run `pnpm --filter @svp/core test` → FAIL.

- [ ] **Step 2: Facts** `packages/core/src/scoring/facts.ts`

```ts
/** The contract between the crawler (which produces facts) and the scoring engine (which reads them). */
export type Family = "seo" | "aeo" | "geo";
export const FAMILIES: readonly Family[] = ["seo", "aeo", "geo"];

/** Crawlers behind AI search answers: blocking them removes a site from citations. */
export const AI_SEARCH_BOTS = ["OAI-SearchBot", "Claude-SearchBot", "PerplexityBot"] as const;
/** Crawlers that collect training data: blocking them is the owner's choice and costs no points (owner decision 2026-10-13). */
export const AI_TRAINING_BOTS = ["GPTBot", "ClaudeBot", "Google-Extended", "Applebot-Extended", "CCBot"] as const;
export type AiSearchBot = (typeof AI_SEARCH_BOTS)[number];
export type AiTrainingBot = (typeof AI_TRAINING_BOTS)[number];

export type SiteFacts = {
  /** Origin after redirects, e.g. "https://www.example.com". */
  origin: string;
  https: boolean;
  robotsTxt: "found" | "missing" | "error";
  /** Whether robots.txt lets each bot fetch the homepage. */
  aiSearchBots: Record<AiSearchBot, boolean>;
  aiTrainingBots: Record<AiTrainingBot, boolean>;
  sitemap: { found: boolean; urlCount: number };
  llmsTxt: boolean;
  pagesFound: number;
  pagesFetched: number;
  /** Fewer pages fetched than intended (slow site or time budget). */
  partial: boolean;
};

export type OrganizationFacts = { name: boolean; url: boolean; sameAs: number };

/** schema.org LocalBusiness subtypes whose names don't end in "Business" (common ones). */
const LOCAL_BUSINESS_TYPES = [
  "LocalBusiness", "ProfessionalService", "LegalService", "Attorney", "Dentist", "Physician", "MedicalClinic", "RealEstateAgent",
  "Plumber", "Electrician", "RoofingContractor", "GeneralContractor", "Restaurant", "Hotel",
];
/** Organization, Corporation, or a LocalBusiness type: the "who is this" entity on a homepage. */
export const isOrganizationType = (t: string) =>
  t === "Organization" || t === "Corporation" || LOCAL_BUSINESS_TYPES.includes(t) || /(?:Business|Store|Organization)$/.test(t);

export type PageFacts = {
  url: string;
  finalUrl: string;
  /** 0 = no response. */
  status: number;
  isHomepage: boolean;
  noindex: boolean;
  googlebotAllowed: boolean;
  /** Absolute URL, or null when missing or invalid. */
  canonical: string | null;
  /** null when the site has no sitemap. */
  inSitemap: boolean | null;
  lang: string | null;
  viewport: boolean;
  title: string | null;
  metaDescription: string | null;
  headings: { level: number; text: string }[];
  /** Words of main text in the raw HTML (no navigation, header, footer, scripts). */
  wordCount: number;
  questionHeadings: string[];
  /** Word counts of the first paragraph after the H1 and after each question heading. */
  answerParagraphWords: number[];
  listsAndTables: number;
  images: { total: number; withAlt: number };
  /** status null = not checked. */
  internalLinks: { url: string; status: number | null }[];
  /** Links to other sites inside the main content. */
  outboundLinks: number;
  jsonLd: { types: string[]; parseErrors: number; organization: OrganizationFacts | null };
  ogType: string | null;
  published: string | null;
  modified: string | null;
  author: string | null;
  statistics: number;
  quotations: number;
};
```

- [ ] **Step 3: Types** `packages/core/src/scoring/types.ts`

```ts
import type { Family, PageFacts, SiteFacts } from "./facts";

/** Evidence behind a check (spec 2A §4.2). "info" lines are shown but never scored. */
export type Tier = "established" | "likely" | "emerging" | "info";
export type Severity = "critical" | "warning" | "notice";

/** value: 1 pass, 0 fail, between = partial, null = not applicable. `finding` says what was found. */
export type Outcome = { value: number | null; finding: string };

export type PageContext = { page: PageFacts; site: SiteFacts; pages: readonly PageFacts[] };
export type SiteContext = { site: SiteFacts; pages: readonly PageFacts[]; homepage: PageFacts | undefined };

type CheckBase = {
  id: string;
  family: Family;
  tier: Tier;
  weight: number;
  severity: Severity | null;
  /** Issue headline. */
  title: string;
  why: string;
  fix: string;
};
export type PageCheck = CheckBase & { scope: "page"; blocker?: boolean; evaluate: (ctx: PageContext) => Outcome };
export type SiteCheck = CheckBase & { scope: "site"; evaluate: (ctx: SiteContext) => Outcome };
export type Check = PageCheck | SiteCheck;
export type Rules = { version: string; checks: readonly Check[] };

export type Scores = Record<Family, number>;
export type CheckResult = { id: string; value: number | null; finding: string };
export type PageResult = { url: string; scores: Scores; blockedBy: string | null; checks: CheckResult[] };
export type Issue = {
  checkId: string;
  family: Family;
  tier: Tier;
  severity: Severity;
  title: string;
  why: string;
  fix: string;
  /** Up to 20 affected page URLs (empty for site-level checks). */
  pages: string[];
  pageCount: number;
  /** How much the family's site score would rise if this were fixed everywhere. */
  pointsToGain: number;
  example: string;
};
export type InfoLine = { checkId: string; title: string; finding: string };
export type ScanResult = {
  scoringVersion: string;
  scores: Scores;
  siteChecks: CheckResult[];
  pages: PageResult[];
  issues: Issue[];
  info: InfoLine[];
  pagesFound: number;
  pagesScanned: number;
  partial: boolean;
};
```

- [ ] **Step 4: URL helpers** `packages/core/src/scoring/urls.ts`

```ts
const bareHost = (host: string) => host.toLowerCase().replace(/^www\./, "");

/** Comparison key for "the same page": no scheme, no www, no fragment, no trailing slash. Throws on invalid URLs. */
export function urlKey(input: string): string {
  const url = new URL(input);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  return `${bareHost(url.hostname)}${url.port ? `:${url.port}` : ""}${path}${url.search}`;
}

/** Same site = same host, with www and the apex treated as one. */
export function sameSite(a: string, b: string): boolean {
  try {
    return bareHost(new URL(a).hostname) === bareHost(new URL(b).hostname) && new URL(a).port === new URL(b).port;
  } catch {
    return false;
  }
}
```

- [ ] **Step 5: Test fixtures** `packages/core/src/scoring/fixtures.ts`

```ts
import type { PageFacts, SiteFacts } from "./facts";

/** A healthy site; tests override what they need. Exported as "@svp/core/testing" (tests only). */
export function makeSite(over: Partial<SiteFacts> = {}): SiteFacts {
  return {
    origin: "https://example.com",
    https: true,
    robotsTxt: "found",
    aiSearchBots: { "OAI-SearchBot": true, "Claude-SearchBot": true, PerplexityBot: true },
    aiTrainingBots: { GPTBot: true, ClaudeBot: true, "Google-Extended": true, "Applebot-Extended": true, CCBot: true },
    sitemap: { found: true, urlCount: 3 },
    llmsTxt: false,
    pagesFound: 1,
    pagesFetched: 1,
    partial: false,
    ...over,
  };
}

/** A healthy page; tests override what they need. */
export function makePage(over: Partial<PageFacts> = {}): PageFacts {
  const url = over.url ?? "https://example.com/";
  return {
    url,
    finalUrl: url,
    status: 200,
    isHomepage: url === "https://example.com/",
    noindex: false,
    googlebotAllowed: true,
    canonical: url,
    inSitemap: true,
    lang: "en",
    viewport: true,
    title: "Example Agency: SEO for small firms",
    metaDescription: "We help small firms get found on Google and in AI answers with plain, practical fixes.",
    headings: [
      { level: 1, text: "SEO for small firms" },
      { level: 2, text: "What do we do?" },
    ],
    wordCount: 400,
    questionHeadings: ["What do we do?"],
    answerParagraphWords: [32],
    listsAndTables: 1,
    images: { total: 2, withAlt: 2 },
    internalLinks: [{ url: "https://example.com/about", status: 200 }],
    outboundLinks: 1,
    jsonLd: { types: ["Organization"], parseErrors: 0, organization: { name: true, url: true, sameAs: 2 } },
    ogType: "website",
    published: null,
    modified: "2026-09-01",
    author: null,
    statistics: 2,
    quotations: 0,
    ...over,
  };
}
```

- [ ] **Step 6: Exports.** Append to `packages/core/src/index.ts`:

```ts
export * from "./scoring/facts";
export * from "./scoring/types";
export * from "./scoring/urls";
```

In `packages/core/package.json`, change `"exports"` to:

```json
  "exports": {
    ".": "./src/index.ts",
    "./observability": "./src/observability.ts",
    "./testing": "./src/scoring/fixtures.ts"
  },
```

- [ ] **Step 7: Verify and commit**

```bash
pnpm --filter @svp/core test && (cd packages/core && npx tsc --noEmit)
git add packages/core && git commit -m "feat(core): scan facts, result types, and URL helpers"
```

---

### Task 4: Core — scoring engine

**Files:** Create `packages/core/src/scoring/engine.ts`, `packages/core/src/scoring/engine.test.ts`; modify `packages/core/src/index.ts`

The engine is pure: facts + rules → scores, check results, issues. It implements spec 2A §4.1 exactly.

- [ ] **Step 1: Failing tests** `packages/core/src/scoring/engine.test.ts`

```ts
import { describe, expect, it } from "vitest";
import { score } from "./engine";
import { makePage, makeSite } from "./fixtures";
import type { Outcome, PageCheck, PageContext, Rules, SiteCheck, SiteContext } from "./types";
import type { Family } from "./facts";

const pageCheck = (id: string, family: Family, weight: number, evaluate: (ctx: PageContext) => Outcome, extra: Partial<PageCheck> = {}): PageCheck => ({
  id, family, weight, evaluate, scope: "page", tier: "established", severity: "warning", title: id, why: "why", fix: "fix", ...extra,
});
const siteCheck = (id: string, family: Family, weight: number, evaluate: (ctx: SiteContext) => Outcome, extra: Partial<SiteCheck> = {}): SiteCheck => ({
  id, family, weight, evaluate, scope: "site", tier: "established", severity: "critical", title: id, why: "why", fix: "fix", ...extra,
});
const ok = (): Outcome => ({ value: 1, finding: "ok" });
const bad = (): Outcome => ({ value: 0, finding: "bad" });
const skip = (): Outcome => ({ value: null, finding: "n/a" });

const base = [pageCheck("a", "seo", 3, ok), pageCheck("b", "seo", 1, bad), pageCheck("c", "seo", 2, skip)];
const rules = (...checks: Rules["checks"]): Rules => ({ version: "test", checks });

describe("score()", () => {
  it("scores a page as earned ÷ available points, leaving out checks that don't apply", () => {
    const r = score(makeSite(), [makePage()], rules(...base));
    expect(r.pages[0]?.scores).toEqual({ seo: 75, aeo: 100, geo: 100 });
    expect(r.scores).toEqual({ seo: 75, aeo: 100, geo: 100 });
    expect(r.pages[0]?.checks.map((c) => c.id)).toEqual(["a", "b", "c"]);
    expect(r.scoringVersion).toBe("test");
  });

  it("weighs site-level checks 30% and the page average 70%", () => {
    const r = score(makeSite(), [makePage()], rules(...base, siteCheck("s", "seo", 1, bad)));
    expect(r.scores.seo).toBe(53); // 0.3 × 0 + 0.7 × 75 = 52.5
  });

  it("scores a blocked page 0 everywhere and reports one issue for the cause", () => {
    const blocker = pageCheck("status", "seo", 0, ({ page }) => (page.status === 200 ? ok() : { value: 0, finding: `Responds ${page.status}` }), { blocker: true, severity: "critical" });
    const pages = [makePage(), makePage({ url: "https://example.com/gone", status: 404, isHomepage: false })];
    const r = score(makeSite(), pages, rules(blocker, ...base));
    expect(r.pages[1]).toMatchObject({ blockedBy: "status", scores: { seo: 0, aeo: 0, geo: 0 } });
    expect(r.pages[1]?.checks).toEqual([{ id: "status", value: 0, finding: "Responds 404" }]);
    expect(r.scores).toEqual({ seo: 38, aeo: 50, geo: 50 });
    const issue = r.issues.find((i) => i.checkId === "status");
    expect(issue).toMatchObject({ pageCount: 1, pages: ["https://example.com/gone"], pointsToGain: 150, example: "Responds 404" });
  });

  it("ranks issues by points to gain, then severity", () => {
    const r = score(makeSite(), [makePage()], rules(...base, siteCheck("s", "seo", 1, bad), pageCheck("d", "aeo", 2, () => ({ value: 0.5, finding: "half" }))));
    expect(r.issues.map((i) => [i.checkId, i.pointsToGain])).toEqual([
      ["d", 50],
      ["s", 30],
      ["b", 17.5],
    ]);
    expect(r.scores.aeo).toBe(50);
  });

  it("aggregates one issue across pages", () => {
    const pages = [makePage(), makePage({ url: "https://example.com/a", isHomepage: false })];
    const r = score(makeSite(), pages, rules(...base));
    expect(r.issues).toHaveLength(1);
    expect(r.issues[0]).toMatchObject({ checkId: "b", pageCount: 2, pointsToGain: 25, tier: "established", severity: "warning" });
  });

  it("shows info lines without scoring them", () => {
    const info = siteCheck("i", "geo", 0, () => ({ value: null, finding: "fyi" }), { tier: "info", severity: null, title: "Info" });
    const r = score(makeSite(), [makePage()], rules(...base, info));
    expect(r.info).toEqual([{ checkId: "i", title: "Info", finding: "fyi" }]);
    expect(r.issues.map((i) => i.checkId)).toEqual(["b"]);
    expect(r.scores.geo).toBe(100);
  });

  it("carries page counts and the partial flag from the site facts", () => {
    const r = score(makeSite({ pagesFound: 12, partial: true }), [makePage()], rules(...base));
    expect(r).toMatchObject({ pagesFound: 12, pagesScanned: 1, partial: true });
  });
});
```

Run `pnpm --filter @svp/core test` → FAIL.

- [ ] **Step 2: Implement** `packages/core/src/scoring/engine.ts`

```ts
import { FAMILIES, type Family, type PageFacts, type SiteFacts } from "./facts";
import type { Check, CheckResult, InfoLine, Issue, PageCheck, PageResult, Rules, ScanResult, Scores, Severity, SiteCheck } from "./types";

/** Share of a family's site score that comes from site-level checks (spec 2A §4.1). */
const SITE_SHARE = 0.3;
const SEVERITY_RANK: Record<Severity, number> = { critical: 0, warning: 1, notice: 2 };
const round1 = (n: number) => Math.round(n * 10) / 10;

type Tally = { earned: number; available: number };

/** Points earned and available in one family, over weighted checks that apply. */
function tally(byId: ReadonlyMap<string, Check>, results: readonly CheckResult[], family: Family): Tally {
  let earned = 0;
  let available = 0;
  for (const r of results) {
    const c = byId.get(r.id);
    if (!c || c.family !== family || c.weight === 0 || r.value === null) continue;
    earned += c.weight * r.value;
    available += c.weight;
  }
  return { earned, available };
}

const perFamily = <T>(fn: (f: Family) => T) => Object.fromEntries(FAMILIES.map((f) => [f, fn(f)])) as Record<Family, T>;

/** Pure: facts + rules → scores, traceable check results, and issues ranked by points to gain. */
export function score(site: SiteFacts, pages: readonly PageFacts[], rules: Rules): ScanResult {
  const byId = new Map(rules.checks.map((c) => [c.id, c]));
  const pageChecks = rules.checks.filter((c): c is PageCheck => c.scope === "page");
  const blockers = pageChecks.filter((c) => c.blocker);
  const regular = pageChecks.filter((c) => !c.blocker);
  const siteChecks = rules.checks.filter((c): c is SiteCheck => c.scope === "site");
  const homepage = pages.find((p) => p.isHomepage);

  const pageResults: PageResult[] = pages.map((page) => {
    const ctx = { page, site, pages };
    const checks: CheckResult[] = [];
    let blockedBy: string | null = null;
    for (const c of blockers) {
      const outcome = c.evaluate(ctx);
      checks.push({ id: c.id, ...outcome });
      if (outcome.value === 0) {
        blockedBy = c.id;
        break;
      }
    }
    if (!blockedBy) for (const c of regular) checks.push({ id: c.id, ...c.evaluate(ctx) });
    const scores = perFamily((f) => {
      if (blockedBy) return 0;
      const t = tally(byId, checks, f);
      return t.available === 0 ? 100 : Math.round((t.earned / t.available) * 100);
    });
    return { url: page.finalUrl, scores, blockedBy, checks };
  });

  const siteResults: CheckResult[] = siteChecks.map((c) => ({ id: c.id, ...c.evaluate({ site, pages, homepage }) }));
  const siteTally = perFamily((f) => tally(byId, siteResults, f));
  const hasSitePart = (f: Family) => siteTally[f].available > 0;
  const pageShare = (f: Family) => (hasSitePart(f) ? 1 - SITE_SHARE : 1);
  const n = Math.max(1, pageResults.length);

  const scores: Scores = perFamily((f) => {
    const pageMean = pageResults.reduce((sum, p) => sum + p.scores[f], 0) / n;
    if (!hasSitePart(f)) return Math.round(pageMean);
    const sitePart = (siteTally[f].earned / siteTally[f].available) * 100;
    return Math.round(SITE_SHARE * sitePart + (1 - SITE_SHARE) * pageMean);
  });

  const issues = new Map<string, Issue>();
  const add = (c: Check, url: string | null, gain: number, finding: string) => {
    const issue = issues.get(c.id) ?? {
      checkId: c.id,
      family: c.family,
      tier: c.tier,
      severity: c.severity ?? "notice",
      title: c.title,
      why: c.why,
      fix: c.fix,
      pages: [],
      pageCount: 0,
      pointsToGain: 0,
      example: finding,
    };
    if (url) {
      issue.pageCount += 1;
      if (issue.pages.length < 20) issue.pages.push(url);
    }
    issue.pointsToGain += gain;
    issues.set(c.id, issue);
  };

  for (const page of pageResults) {
    if (page.blockedBy) {
      const blocker = byId.get(page.blockedBy)!;
      // Upper bound: what this page could add to all three scores once it can be indexed.
      const gain = FAMILIES.reduce((sum, f) => sum + (pageShare(f) * 100) / n, 0);
      add(blocker, page.url, gain, page.checks.at(-1)!.finding);
      continue;
    }
    for (const r of page.checks) {
      const c = byId.get(r.id)!;
      if (c.weight === 0 || r.value === null || r.value >= 1) continue;
      const t = tally(byId, page.checks, c.family);
      add(c, page.url, (pageShare(c.family) * ((c.weight * (1 - r.value)) / t.available) * 100) / n, r.finding);
    }
  }
  for (const r of siteResults) {
    const c = byId.get(r.id)!;
    if (c.weight === 0 || r.value === null || r.value >= 1) continue;
    add(c, null, SITE_SHARE * ((c.weight * (1 - r.value)) / siteTally[c.family].available) * 100, r.finding);
  }

  const ranked = [...issues.values()]
    .map((i) => ({ ...i, pointsToGain: round1(i.pointsToGain) }))
    .sort((a, b) => b.pointsToGain - a.pointsToGain || SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]);

  const info: InfoLine[] = siteChecks
    .filter((c) => c.tier === "info")
    .map((c) => ({ checkId: c.id, title: c.title, finding: siteResults.find((r) => r.id === c.id)!.finding }));

  return {
    scoringVersion: rules.version,
    scores,
    siteChecks: siteResults,
    pages: pageResults,
    issues: ranked,
    info,
    pagesFound: site.pagesFound,
    pagesScanned: pages.length,
    partial: site.partial,
  };
}
```

Append to `packages/core/src/index.ts`:

```ts
export * from "./scoring/engine";
```

- [ ] **Step 3: Verify and commit**

```bash
pnpm --filter @svp/core test && (cd packages/core && npx tsc --noEmit)
git add packages/core && git commit -m "feat(core): pure scoring engine with traceable checks and ranked issues"
```

Expected: all engine tests PASS (the expected numbers in the tests are the spec's formulas worked by hand; if one fails, fix the engine, not the number).

---
### Task 5: Rules v1 — helpers and SEO checks

**Files:** Create `packages/core/src/scoring/rules-v1/helpers.ts`, `packages/core/src/scoring/rules-v1/seo.ts`, `packages/core/src/scoring/rules-v1/seo.test.ts`

This folder is **the grading rules** the owner changes (through a normal code change) when grading should change. Weights and tiers are spec 2A §5.1.

- [ ] **Step 1: Failing tests** `packages/core/src/scoring/rules-v1/seo.test.ts`

```ts
import { describe, expect, it } from "vitest";
import { makePage, makeSite } from "../fixtures";
import type { PageFacts, SiteFacts } from "../facts";
import { SEO_CHECKS } from "./seo";

function evalPage(id: string, over: Partial<PageFacts> = {}, others: PageFacts[] = []) {
  const check = SEO_CHECKS.find((c) => c.id === id);
  if (!check || check.scope !== "page") throw new Error(`no page check ${id}`);
  const page = makePage(over);
  return check.evaluate({ page, site: makeSite(), pages: [page, ...others] });
}
function evalSite(id: string, over: Partial<SiteFacts> = {}) {
  const check = SEO_CHECKS.find((c) => c.id === id);
  if (!check || check.scope !== "site") throw new Error(`no site check ${id}`);
  const homepage = makePage();
  return check.evaluate({ site: makeSite(over), pages: [homepage], homepage });
}
const other = (over: Partial<PageFacts> = {}) => makePage({ url: "https://example.com/other", isHomepage: false, title: "Another page title here", ...over });

describe("SEO checks", () => {
  it.each([
    ["seo.status_ok", {}, 1],
    ["seo.status_ok", { status: 404 }, 0],
    ["seo.status_ok", { status: 0 }, 0],
    ["seo.indexable", { noindex: true }, 0],
    ["seo.googlebot_allowed", { googlebotAllowed: false }, 0],
    ["seo.canonical", {}, 1],
    ["seo.canonical", { canonical: null }, 0],
    ["seo.canonical", { canonical: "https://elsewhere.com/" }, 0.5],
    ["seo.in_sitemap", { inSitemap: false }, 0],
    ["seo.in_sitemap", { inSitemap: null }, null],
    ["seo.title_present", { title: null }, 0],
    ["seo.title_length", { title: "x".repeat(80) }, 0.5],
    ["seo.title_length", { title: null }, null],
    ["seo.meta_description", { metaDescription: null }, 0],
    ["seo.meta_description", { metaDescription: "Too short." }, 0.5],
    ["seo.h1_single", { headings: [] }, 0],
    ["seo.h1_single", { headings: [{ level: 1, text: "A" }, { level: 1, text: "B" }] }, 0.5],
    ["seo.heading_order", { headings: [{ level: 1, text: "A" }, { level: 3, text: "C" }] }, 0],
    ["seo.heading_order", { headings: [] }, null],
    ["seo.lang", { lang: null }, 0],
    ["seo.viewport", { viewport: false }, 0],
    ["seo.internal_links_ok", { internalLinks: [{ url: "https://example.com/a", status: 200 }, { url: "https://example.com/b", status: 404 }] }, 0.5],
    ["seo.internal_links_ok", { internalLinks: [{ url: "https://example.com/a", status: null }] }, null],
    ["seo.image_alt", { images: { total: 4, withAlt: 1 } }, 0.25],
    ["seo.image_alt", { images: { total: 0, withAlt: 0 } }, null],
  ] as const)("%s %j → %s", (id, over, expected) => {
    expect(evalPage(id, over as Partial<PageFacts>).value).toBe(expected);
  });

  it("canonical pointing at a page that can't be indexed fails", () => {
    const target = other({ url: "https://example.com/old", noindex: true });
    expect(evalPage("seo.canonical", { canonical: "https://example.com/old" }, [target]).value).toBe(0);
  });

  it("title uniqueness compares scanned pages, and needs at least two", () => {
    expect(evalPage("seo.title_unique").value).toBeNull();
    expect(evalPage("seo.title_unique", {}, [other()]).value).toBe(1);
    expect(evalPage("seo.title_unique", {}, [other({ title: "example agency: seo for small firms " })]).value).toBe(0);
  });

  it("site checks: HTTPS and sitemap", () => {
    expect(evalSite("seo.https").value).toBe(1);
    expect(evalSite("seo.https", { https: false }).value).toBe(0);
    expect(evalSite("seo.sitemap", { sitemap: { found: false, urlCount: 0 } }).value).toBe(0);
  });

  it("findings say what was found", () => {
    expect(evalPage("seo.title_length", { title: "x".repeat(80) }).finding).toBe("Title is 80 characters (aim for 15–65)");
    expect(evalPage("seo.image_alt", { images: { total: 4, withAlt: 1 } }).finding).toBe("3 of 4 images have no alt text");
  });
});
```

Run `pnpm --filter @svp/core test` → FAIL.

- [ ] **Step 2: Helpers** `packages/core/src/scoring/rules-v1/helpers.ts`

```ts
import { isOrganizationType, type PageFacts } from "../facts";
import type { Outcome, PageCheck, SiteCheck } from "../types";

export const pass = (finding: string): Outcome => ({ value: 1, finding });
export const fail = (finding: string): Outcome => ({ value: 0, finding });
export const partial = (value: number, finding: string): Outcome => ({ value: Math.max(0, Math.min(1, value)), finding });
export const na = (finding: string): Outcome => ({ value: null, finding });

export const pageCheck = (c: Omit<PageCheck, "scope">): PageCheck => ({ scope: "page", ...c });
export const siteCheck = (c: Omit<SiteCheck, "scope">): SiteCheck => ({ scope: "site", ...c });

export const quote = (s: string, max = 70) => `"${s.length > max ? `${s.slice(0, max - 1)}…` : s}"`;
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Checks about depth of content don't apply to short pages (contact, thank-you, legal). */
export const LONG_FORM_WORDS = 300;

const ARTICLE_TYPES = ["Article", "BlogPosting", "NewsArticle", "TechArticle", "Report"];
export const isArticle = (p: PageFacts) => p.ogType === "article" || p.jsonLd.types.some((t) => ARTICLE_TYPES.includes(t));

const MEANINGFUL_TYPES = [
  ...ARTICLE_TYPES,
  "Product", "Organization", "LocalBusiness", "BreadcrumbList", "Service", "FAQPage", "WebPage", "WebSite", "AboutPage",
  "ContactPage", "CollectionPage", "ItemPage", "Event", "Recipe", "Course", "SoftwareApplication", "Person",
];
export const isMeaningfulType = (t: string) => MEANINGFUL_TYPES.includes(t) || isOrganizationType(t);
```

- [ ] **Step 3: SEO checks** `packages/core/src/scoring/rules-v1/seo.ts`

```ts
import { urlKey } from "../urls";
import type { Check } from "../types";
import { fail, na, pageCheck, partial, pass, plural, quote, siteCheck } from "./helpers";

const sameUrl = (a: string, b: string) => {
  try {
    return urlKey(a) === urlKey(b);
  } catch {
    return false;
  }
};
const sameOrigin = (a: string, b: string) => {
  try {
    return new URL(a).hostname.replace(/^www\./, "") === new URL(b).hostname.replace(/^www\./, "");
  } catch {
    return false;
  }
};

export const SEO_CHECKS: readonly Check[] = [
  pageCheck({
    id: "seo.status_ok", family: "seo", tier: "established", weight: 0, severity: "critical", blocker: true,
    title: "Page doesn't load",
    why: "Search engines and AI crawlers can only use pages that load successfully.",
    fix: "Fix the error or redirect the address to a working page.",
    evaluate: ({ page }) => (page.status === 200 ? pass("Responds 200") : fail(page.status === 0 ? "Didn't respond" : `Responds ${page.status}`)),
  }),
  pageCheck({
    id: "seo.indexable", family: "seo", tier: "established", weight: 0, severity: "critical", blocker: true,
    title: "Page is hidden from search (noindex)",
    why: "A noindex tag tells Google and other engines to leave the page out of results, including AI answers.",
    fix: "Remove the noindex robots tag (or X-Robots-Tag header) if this page should be found.",
    evaluate: ({ page }) => (page.noindex ? fail("Marked noindex") : pass("Indexable")),
  }),
  pageCheck({
    id: "seo.googlebot_allowed", family: "seo", tier: "established", weight: 0, severity: "critical", blocker: true,
    title: "robots.txt blocks Google from the page",
    why: "Google can't read a page its crawler is told not to visit, so it can't rank or cite it.",
    fix: "Remove the Disallow rule in robots.txt that covers this page.",
    evaluate: ({ page }) => (page.googlebotAllowed ? pass("Googlebot allowed") : fail("robots.txt blocks Googlebot from this page")),
  }),
  siteCheck({
    id: "seo.https", family: "seo", tier: "established", weight: 6, severity: "critical",
    title: "Site isn't served over HTTPS",
    why: "HTTPS is a Google ranking signal and browsers warn visitors about insecure pages.",
    fix: "Install a TLS certificate and redirect every http:// address to https://.",
    evaluate: ({ site }) => (site.https ? pass("Served over HTTPS") : fail("Served over plain HTTP")),
  }),
  siteCheck({
    id: "seo.sitemap", family: "seo", tier: "established", weight: 4, severity: "warning",
    title: "No XML sitemap",
    why: "A sitemap tells search engines which pages exist, so new and deep pages are found faster.",
    fix: "Publish a sitemap (most SEO plugins do it) and list it in robots.txt.",
    evaluate: ({ site }) => (site.sitemap.found ? pass(`Sitemap lists ${plural(site.sitemap.urlCount, "URL")}`) : fail("No XML sitemap found in robots.txt or at /sitemap.xml")),
  }),
  pageCheck({
    id: "seo.canonical", family: "seo", tier: "established", weight: 5, severity: "warning",
    title: "Canonical tag missing or pointing somewhere odd",
    why: "The canonical tag tells engines which address is the main copy of a page, so ranking signals aren't split.",
    fix: "Add <link rel=\"canonical\"> with the page's own full address (SEO plugins do this).",
    evaluate: ({ page, pages }) => {
      const c = page.canonical;
      if (!c) return fail("No canonical tag");
      if (!sameOrigin(c, page.finalUrl)) return partial(0.5, `Canonical points to another site: ${c}`);
      const target = pages.find((p) => p !== page && (sameUrl(p.finalUrl, c) || sameUrl(p.url, c)));
      if (target && (target.status !== 200 || target.noindex)) return fail(`Canonical points to a page that can't be indexed: ${c}`);
      return pass(sameUrl(c, page.finalUrl) ? "Canonical points to itself" : `Canonical points to ${c}`);
    },
  }),
  pageCheck({
    id: "seo.in_sitemap", family: "seo", tier: "established", weight: 3, severity: "notice",
    title: "Page missing from the sitemap",
    why: "Pages left out of the sitemap are found later, or not at all, when few links point to them.",
    fix: "Include the page in your sitemap (check your SEO plugin's sitemap settings).",
    evaluate: ({ page }) => (page.inSitemap === null ? na("No sitemap") : page.inSitemap ? pass("Listed in the sitemap") : fail("Not listed in the sitemap")),
  }),
  pageCheck({
    id: "seo.title_present", family: "seo", tier: "established", weight: 8, severity: "critical",
    title: "Page has no title",
    why: "The title is the headline shown in search results and one of the strongest on-page signals.",
    fix: "Give every page a unique, descriptive <title>.",
    evaluate: ({ page }) => (page.title ? pass(`Title: ${quote(page.title)}`) : fail("No title")),
  }),
  pageCheck({
    id: "seo.title_length", family: "seo", tier: "established", weight: 3, severity: "notice",
    title: "Title too short or too long",
    why: "Very short titles say little; long ones get cut off in search results.",
    fix: "Aim for 15–65 characters with the main topic first.",
    evaluate: ({ page }) => {
      if (!page.title) return na("No title");
      const len = page.title.length;
      return len >= 15 && len <= 65 ? pass(`Title is ${len} characters`) : partial(0.5, `Title is ${len} characters (aim for 15–65)`);
    },
  }),
  pageCheck({
    id: "seo.title_unique", family: "seo", tier: "established", weight: 4, severity: "warning",
    title: "Several pages share the same title",
    why: "Duplicate titles make pages compete with each other and confuse which one should rank.",
    fix: "Write a distinct title for each page.",
    evaluate: ({ page, pages }) => {
      if (!page.title) return na("No title");
      const titled = pages.filter((p) => p.status === 200 && p.title);
      if (titled.length < 2) return na("Only one page scanned");
      const key = page.title.trim().toLowerCase();
      const dupes = titled.filter((p) => p !== page && p.title!.trim().toLowerCase() === key).length;
      return dupes === 0 ? pass("Unique title") : fail(`Same title as ${plural(dupes, "other page")}`);
    },
  }),
  pageCheck({
    id: "seo.meta_description", family: "seo", tier: "likely", weight: 4, severity: "warning",
    title: "Meta description missing or the wrong length",
    why: "The meta description is often the snippet under your result; a good one earns more clicks.",
    fix: "Write a 50–160 character summary that answers why someone should open the page.",
    evaluate: ({ page }) => {
      const d = page.metaDescription;
      if (!d) return fail("No meta description");
      return d.length >= 50 && d.length <= 160 ? pass(`${d.length} characters`) : partial(0.5, `Meta description is ${d.length} characters (aim for 50–160)`);
    },
  }),
  pageCheck({
    id: "seo.h1_single", family: "seo", tier: "established", weight: 5, severity: "warning",
    title: "Page needs exactly one H1 heading",
    why: "The H1 tells readers and engines what the page is about; none or several blurs that.",
    fix: "Use one H1 for the page's main topic and H2–H6 for sections.",
    evaluate: ({ page }) => {
      const h1 = page.headings.filter((h) => h.level === 1);
      if (h1.length === 0) return fail("No H1");
      return h1.length === 1 ? pass(`H1: ${quote(h1[0]!.text)}`) : partial(0.5, `${h1.length} H1 headings`);
    },
  }),
  pageCheck({
    id: "seo.heading_order", family: "seo", tier: "established", weight: 2, severity: "notice",
    title: "Heading levels skip",
    why: "Skipped levels (H1 → H3) break the outline that engines and screen readers rely on.",
    fix: "Nest headings in order: H2 under H1, H3 under H2.",
    evaluate: ({ page }) => {
      if (page.headings.length === 0) return na("No headings");
      for (let i = 1; i < page.headings.length; i++) {
        const prev = page.headings[i - 1]!;
        const cur = page.headings[i]!;
        if (cur.level > prev.level + 1) return fail(`Jumps from H${prev.level} to H${cur.level} at ${quote(cur.text, 50)}`);
      }
      return pass("Headings in order");
    },
  }),
  pageCheck({
    id: "seo.lang", family: "seo", tier: "established", weight: 3, severity: "notice",
    title: "Page language not declared",
    why: "The lang attribute helps engines serve the page to the right audience and screen readers pronounce it.",
    fix: "Set <html lang=\"…\"> (WordPress: Settings → General → Site Language).",
    evaluate: ({ page }) => (page.lang ? pass(`lang="${page.lang}"`) : fail("No lang attribute on <html>")),
  }),
  pageCheck({
    id: "seo.viewport", family: "seo", tier: "established", weight: 5, severity: "warning",
    title: "Not set up for mobile",
    why: "Google indexes the mobile version of pages; without a viewport tag, phones show a shrunken desktop page.",
    fix: "Add <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"> (most themes do).",
    evaluate: ({ page }) => (page.viewport ? pass("Mobile viewport set") : fail("No mobile viewport meta tag")),
  }),
  pageCheck({
    id: "seo.internal_links_ok", family: "seo", tier: "established", weight: 5, severity: "warning",
    title: "Broken internal links",
    why: "Broken links waste crawl time, lose ranking signals, and frustrate visitors.",
    fix: "Update or remove links that return errors, or redirect the old addresses.",
    evaluate: ({ page }) => {
      const checked = page.internalLinks.filter((l) => l.status !== null);
      if (checked.length === 0) return na("No internal links checked");
      const broken = checked.filter((l) => l.status === 0 || (l.status ?? 0) >= 400);
      if (broken.length === 0) return pass(`${plural(checked.length, "internal link")} checked, none broken`);
      return partial(1 - broken.length / checked.length, `${broken.length} of ${checked.length} internal links broken, e.g. ${broken[0]!.url}`);
    },
  }),
  pageCheck({
    id: "seo.image_alt", family: "seo", tier: "established", weight: 4, severity: "warning",
    title: "Images without alt text",
    why: "Alt text is how engines and screen readers understand images; it also helps image search.",
    fix: "Describe each meaningful image in its alt text; use alt=\"\" for decorative ones.",
    evaluate: ({ page }) => {
      const { total, withAlt } = page.images;
      if (total === 0) return na("No images");
      return withAlt === total ? pass(`All ${plural(total, "image")} have alt text`) : partial(withAlt / total, `${total - withAlt} of ${total} images have no alt text`);
    },
  }),
];
```

Note: `seo.canonical` uses `sameOrigin` (www-insensitive host) so `https://www.example.com` canonicals on `https://example.com` pages pass.

- [ ] **Step 4: Verify and commit**

```bash
pnpm --filter @svp/core test && (cd packages/core && npx tsc --noEmit)
git add packages/core && git commit -m "feat(core): rules v1 SEO checks"
```

---

### Task 6: Rules v1 — AEO and GEO checks, and the rule set

**Files:** Create `packages/core/src/scoring/rules-v1/{aeo,geo,index}.ts`, `packages/core/src/scoring/rules-v1/{aeo-geo,rules}.test.ts`; modify `packages/core/src/index.ts`

Weights and tiers: spec 2A §5.2–5.3. Owner decision: blocking AI *training* bots is an info line, never a penalty.

- [ ] **Step 1: Failing tests** `packages/core/src/scoring/rules-v1/aeo-geo.test.ts`

```ts
import { describe, expect, it } from "vitest";
import { makePage, makeSite } from "../fixtures";
import type { PageFacts, SiteFacts } from "../facts";
import { AEO_CHECKS } from "./aeo";
import { GEO_CHECKS } from "./geo";

const ALL = [...AEO_CHECKS, ...GEO_CHECKS];
function evalPage(id: string, over: Partial<PageFacts> = {}) {
  const check = ALL.find((c) => c.id === id);
  if (!check || check.scope !== "page") throw new Error(`no page check ${id}`);
  const page = makePage(over);
  return check.evaluate({ page, site: makeSite(), pages: [page] });
}
/** Pass `null` for "homepage not scanned". */
function evalSite(id: string, over: Partial<SiteFacts> = {}, homepage: PageFacts | null = makePage()) {
  const check = ALL.find((c) => c.id === id);
  if (!check || check.scope !== "site") throw new Error(`no site check ${id}`);
  return check.evaluate({ site: makeSite(over), pages: homepage ? [homepage] : [], homepage: homepage ?? undefined });
}
const article = { isHomepage: false, url: "https://example.com/blog/post", ogType: "article" } as const;

describe("AEO checks", () => {
  it.each([
    ["aeo.content_in_html", {}, 1],
    ["aeo.content_in_html", { wordCount: 75 }, 0.5],
    ["aeo.content_in_html", { wordCount: 0 }, 0],
    ["aeo.question_headings", { questionHeadings: [] }, 0],
    ["aeo.question_headings", { wordCount: 120, questionHeadings: [] }, null],
    ["aeo.answer_first", {}, 1],
    ["aeo.answer_first", { answerParagraphWords: [140] }, 0],
    ["aeo.answer_first", { answerParagraphWords: [] }, 0],
    ["aeo.answer_first", { headings: [], questionHeadings: [], answerParagraphWords: [] }, null],
    ["aeo.structured_lists", { listsAndTables: 0 }, 0],
    ["aeo.structured_lists", { wordCount: 120, listsAndTables: 0 }, null],
    ["aeo.schema_page_type", {}, 1],
    ["aeo.schema_page_type", { jsonLd: { types: [], parseErrors: 0, organization: null } }, 0],
    ["aeo.schema_page_type", { jsonLd: { types: ["Organization"], parseErrors: 1, organization: null } }, 0],
    ["aeo.schema_page_type", { jsonLd: { types: ["Dentist"], parseErrors: 0, organization: null } }, 1],
    ["aeo.faq_markup", {}, 0],
    ["aeo.faq_markup", { jsonLd: { types: ["FAQPage"], parseErrors: 0, organization: null } }, 1],
    ["aeo.faq_markup", { questionHeadings: [] }, null],
  ] as const)("%s %j → %s", (id, over, expected) => {
    expect(evalPage(id, over as Partial<PageFacts>).value).toBe(expected);
  });
});

describe("GEO checks", () => {
  it.each([
    ["geo.text_in_html", { wordCount: 30 }, 0.2],
    ["geo.citable_facts", {}, 1],
    ["geo.citable_facts", { statistics: 0, quotations: 1 }, 0.5],
    ["geo.citable_facts", { statistics: 0, quotations: 0 }, 0],
    ["geo.citable_facts", { wordCount: 200, statistics: 0 }, null],
    ["geo.outbound_citations", { outboundLinks: 0 }, 0],
    ["geo.freshness", {}, null],
    ["geo.freshness", { ...article, modified: null, published: null }, 0],
    ["geo.freshness", { ...article, published: "2026-01-02" }, 1],
    ["geo.author", { ...article, author: null }, 0],
    ["geo.author", { ...article, author: "Jordan Lee" }, 1],
    ["geo.author", { isHomepage: false, url: "https://example.com/services" }, null],
  ] as const)("%s %j → %s", (id, over, expected) => {
    expect(evalPage(id, over as Partial<PageFacts>).value).toBe(expected);
  });

  it("AI search bots: partial credit by share allowed", () => {
    expect(evalSite("geo.ai_search_bots").value).toBe(1);
    const r = evalSite("geo.ai_search_bots", { aiSearchBots: { "OAI-SearchBot": false, "Claude-SearchBot": true, PerplexityBot: true } });
    expect(r.value).toBeCloseTo(2 / 3);
    expect(r.finding).toBe("robots.txt blocks OAI-SearchBot");
  });

  it("organization data on the homepage", () => {
    expect(evalSite("geo.organization_schema").value).toBe(1);
    expect(evalSite("geo.organization_schema", {}, makePage({ jsonLd: { types: [], parseErrors: 0, organization: null } })).value).toBe(0);
    expect(evalSite("geo.organization_schema", {}, makePage({ jsonLd: { types: ["Organization"], parseErrors: 0, organization: { name: true, url: true, sameAs: 0 } } })).value).toBe(0.5);
    expect(evalSite("geo.organization_schema", {}, null).value).toBeNull();
  });

  it("training bots and llms.txt are information only", () => {
    const blocked = evalSite("geo.training_bots", { aiTrainingBots: { GPTBot: false, ClaudeBot: false, "Google-Extended": true, "Applebot-Extended": true, CCBot: true } });
    expect(blocked).toEqual({ value: null, finding: "robots.txt blocks AI training bots: GPTBot, ClaudeBot. This doesn't affect AI search answers." });
    expect(evalSite("geo.llms_txt").value).toBeNull();
  });
});
```

`packages/core/src/scoring/rules-v1/rules.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { RULES_V1 } from "./index";

const RANGES = { established: [2, 10], likely: [2, 5], emerging: [0, 1], info: [0, 0] } as const;

describe("RULES_V1", () => {
  it("is version v1 with unique ids and complete explanations", () => {
    expect(RULES_V1.version).toBe("v1");
    const ids = RULES_V1.checks.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const c of RULES_V1.checks) {
      expect(c.id.startsWith(`${c.family}.`), c.id).toBe(true);
      expect(c.title.length, c.id).toBeGreaterThan(5);
      expect(c.why.length, c.id).toBeGreaterThan(20);
      expect(c.fix.length, c.id).toBeGreaterThan(10);
    }
  });

  it("keeps every weight inside its evidence tier's range (blockers carry no weight)", () => {
    for (const c of RULES_V1.checks) {
      if (c.scope === "page" && c.blocker) {
        expect(c.weight, c.id).toBe(0);
        continue;
      }
      const [min, max] = RANGES[c.tier];
      expect(c.weight, c.id).toBeGreaterThanOrEqual(min);
      expect(c.weight, c.id).toBeLessThanOrEqual(max);
      expect(c.severity === null, c.id).toBe(c.tier === "info");
    }
  });

  it("covers all three families and the three blockers", () => {
    const families = new Set(RULES_V1.checks.map((c) => c.family));
    expect([...families].sort()).toEqual(["aeo", "geo", "seo"]);
    expect(RULES_V1.checks.filter((c) => c.scope === "page" && c.blocker).map((c) => c.id)).toEqual(["seo.status_ok", "seo.indexable", "seo.googlebot_allowed"]);
    expect(RULES_V1.checks).toHaveLength(32);
  });
});
```

Run `pnpm --filter @svp/core test` → FAIL.

- [ ] **Step 2: AEO checks** `packages/core/src/scoring/rules-v1/aeo.ts`

```ts
import type { Check } from "../types";
import { fail, isMeaningfulType, LONG_FORM_WORDS, na, pageCheck, partial, pass, plural, quote } from "./helpers";

const MIN_WORDS = 150;
const ANSWER_MAX_WORDS = 60;

export const AEO_CHECKS: readonly Check[] = [
  pageCheck({
    id: "aeo.content_in_html", family: "aeo", tier: "established", weight: 10, severity: "critical",
    title: "Little or no text in the page's HTML",
    why: "Answer engines read the HTML as delivered; text that only appears after JavaScript runs may never be seen.",
    fix: "Render the main content on the server (WordPress does by default; check page builders and JavaScript widgets).",
    evaluate: ({ page }) =>
      page.wordCount >= MIN_WORDS
        ? pass(`${page.wordCount} words of text in the HTML`)
        : partial(page.wordCount / MIN_WORDS, `Only ${plural(page.wordCount, "word")} of text in the HTML; content may depend on JavaScript`),
  }),
  pageCheck({
    id: "aeo.question_headings", family: "aeo", tier: "likely", weight: 4, severity: "notice",
    title: "No question-style headings",
    why: "Headings phrased as the questions people ask make it easy for answer engines to match and quote a section.",
    fix: "Turn key section headings into questions your customers ask (\"How much does X cost?\").",
    evaluate: ({ page }) => {
      if (page.wordCount < LONG_FORM_WORDS) return na("Short page");
      return page.questionHeadings.length > 0
        ? pass(`${plural(page.questionHeadings.length, "question heading")}, e.g. ${quote(page.questionHeadings[0]!, 60)}`)
        : fail("No question-style headings");
    },
  }),
  pageCheck({
    id: "aeo.answer_first", family: "aeo", tier: "likely", weight: 5, severity: "warning",
    title: "Answers aren't up front",
    why: "Answer engines favor a short, direct answer right after the heading; most AI citations come from the top of a page.",
    fix: "Open the page and each question section with a 1–2 sentence answer (under 60 words), then the detail.",
    evaluate: ({ page }) => {
      const hasH1 = page.headings.some((h) => h.level === 1);
      if (!hasH1 && page.questionHeadings.length === 0) return na("No H1 or question headings");
      if (page.answerParagraphWords.length === 0) return fail("No paragraph follows the H1 or question headings");
      if (page.answerParagraphWords.some((w) => w > 0 && w <= ANSWER_MAX_WORDS)) return pass("A short answer follows a heading");
      return fail(`The text after the headings runs ${Math.min(...page.answerParagraphWords)}+ words; open with a short answer`);
    },
  }),
  pageCheck({
    id: "aeo.structured_lists", family: "aeo", tier: "likely", weight: 2, severity: "notice",
    title: "No lists or tables",
    why: "Steps, options, and comparisons in lists or tables are easy for engines to lift into answers.",
    fix: "Present steps, features, or comparisons as a list or table.",
    evaluate: ({ page }) => {
      if (page.wordCount < LONG_FORM_WORDS) return na("Short page");
      return page.listsAndTables > 0 ? pass(`${plural(page.listsAndTables, "list or table", "lists or tables")}`) : fail("No lists or tables");
    },
  }),
  pageCheck({
    id: "aeo.schema_page_type", family: "aeo", tier: "likely", weight: 4, severity: "warning",
    title: "No usable structured data",
    why: "Structured data (JSON-LD) states what a page is (article, product, business) in a form machines read reliably.",
    fix: "Add JSON-LD for the page type (SEO plugins add Article, Organization, and Breadcrumb data) and fix any that won't parse.",
    evaluate: ({ page }) => {
      if (page.jsonLd.parseErrors > 0) return fail(`${plural(page.jsonLd.parseErrors, "JSON-LD block")} can't be parsed`);
      const found = page.jsonLd.types.filter(isMeaningfulType);
      return found.length > 0 ? pass(`Structured data: ${found.slice(0, 4).join(", ")}`) : fail("No structured data (JSON-LD)");
    },
  }),
  pageCheck({
    id: "aeo.faq_markup", family: "aeo", tier: "emerging", weight: 1, severity: "notice",
    title: "Questions without FAQ markup",
    why: "Emerging: FAQPage markup may help engines pair questions with answers. Google no longer shows FAQ rich results, so this is weighted lightly.",
    fix: "If the page is a real FAQ, add FAQPage JSON-LD that matches the visible questions and answers.",
    evaluate: ({ page }) => {
      if (page.questionHeadings.length === 0) return na("No question headings");
      return page.jsonLd.types.includes("FAQPage") ? pass("FAQPage markup present") : fail("Question headings without FAQPage markup");
    },
  }),
];
```

- [ ] **Step 3: GEO checks** `packages/core/src/scoring/rules-v1/geo.ts`

```ts
import { AI_SEARCH_BOTS, AI_TRAINING_BOTS } from "../facts";
import type { Check } from "../types";
import { fail, isArticle, LONG_FORM_WORDS, na, pageCheck, partial, pass, plural, siteCheck } from "./helpers";

const MIN_WORDS = 150;

export const GEO_CHECKS: readonly Check[] = [
  siteCheck({
    id: "geo.ai_search_bots", family: "geo", tier: "established", weight: 10, severity: "critical",
    title: "AI search crawlers are blocked",
    why: "ChatGPT search, Claude, and Perplexity can only cite sites their search crawlers may read. Blocking them removes you from their answers.",
    fix: "In robots.txt, allow OAI-SearchBot, Claude-SearchBot, and PerplexityBot. (You can still block training bots like GPTBot.)",
    evaluate: ({ site }) => {
      const blocked = AI_SEARCH_BOTS.filter((b) => !site.aiSearchBots[b]);
      if (blocked.length === 0) return pass("OAI-SearchBot, Claude-SearchBot, and PerplexityBot are allowed");
      return partial((AI_SEARCH_BOTS.length - blocked.length) / AI_SEARCH_BOTS.length, `robots.txt blocks ${blocked.join(", ")}`);
    },
  }),
  siteCheck({
    id: "geo.organization_schema", family: "geo", tier: "likely", weight: 5, severity: "warning",
    title: "Business identity isn't spelled out",
    why: "Organization data with links to your official profiles helps AI systems recognize who you are and connect mentions of you across the web.",
    fix: "Add Organization or LocalBusiness JSON-LD to the homepage with name, url, and sameAs links to your official profiles.",
    evaluate: ({ homepage }) => {
      if (!homepage) return na("Homepage not scanned");
      const org = homepage.jsonLd.organization;
      if (!org) return fail("No Organization or LocalBusiness structured data on the homepage");
      if (!org.name || !org.url) return partial(0.5, "Organization data is missing its name or url");
      if (org.sameAs === 0) return partial(0.5, "Organization data has no sameAs links to official profiles");
      return pass(`Organization data with ${plural(org.sameAs, "sameAs link")}`);
    },
  }),
  siteCheck({
    id: "geo.llms_txt", family: "geo", tier: "info", weight: 0, severity: null,
    title: "llms.txt",
    why: "A proposed file that summarizes a site for AI tools. Google Search ignores it and AI crawlers rarely request it, so it isn't scored.",
    fix: "Optional. Useful mainly for documentation sites used by developer tools.",
    evaluate: ({ site }) => na(site.llmsTxt ? "/llms.txt found" : "No /llms.txt (no major search engine uses it yet)"),
  }),
  siteCheck({
    id: "geo.training_bots", family: "geo", tier: "info", weight: 0, severity: null,
    title: "AI training crawlers",
    why: "Training crawlers collect content to train AI models. Allowing or blocking them is your choice and doesn't change AI search answers.",
    fix: "No action needed unless you want to change your training-data policy in robots.txt.",
    evaluate: ({ site }) => {
      const blocked = AI_TRAINING_BOTS.filter((b) => !site.aiTrainingBots[b]);
      return na(blocked.length ? `robots.txt blocks AI training bots: ${blocked.join(", ")}. This doesn't affect AI search answers.` : "AI training bots are allowed.");
    },
  }),
  pageCheck({
    id: "geo.text_in_html", family: "geo", tier: "established", weight: 8, severity: "critical",
    title: "AI crawlers can't see the page's text",
    why: "The crawlers behind ChatGPT, Claude, and Perplexity don't run JavaScript. Text that needs JavaScript is invisible to them.",
    fix: "Make sure the main content is in the HTML the server sends (check page builders and JavaScript widgets).",
    evaluate: ({ page }) =>
      page.wordCount >= MIN_WORDS
        ? pass(`${page.wordCount} words visible without JavaScript`)
        : partial(page.wordCount / MIN_WORDS, `Only ${plural(page.wordCount, "word")} visible without JavaScript`),
  }),
  pageCheck({
    id: "geo.citable_facts", family: "geo", tier: "likely", weight: 5, severity: "warning",
    title: "No concrete facts to cite",
    why: "Research on generative engines found that statistics and quotations make content noticeably more likely to be cited.",
    fix: "Add specific figures, results, or short quotations from named sources where they're true and relevant.",
    evaluate: ({ page }) => {
      if (page.wordCount < LONG_FORM_WORDS) return na("Short page");
      const n = page.statistics + page.quotations;
      const found = `${plural(page.statistics, "statistic")} and ${plural(page.quotations, "quotation")}`;
      if (n >= 2) return pass(found);
      return n === 1 ? partial(0.5, found) : fail("No statistics, figures, or quotations");
    },
  }),
  pageCheck({
    id: "geo.outbound_citations", family: "geo", tier: "likely", weight: 4, severity: "notice",
    title: "No sources cited",
    why: "Linking to the sources behind your claims makes content more trustworthy to readers and AI systems alike.",
    fix: "Link to the studies, standards, or official pages your content relies on.",
    evaluate: ({ page }) => {
      if (page.wordCount < LONG_FORM_WORDS) return na("Short page");
      return page.outboundLinks > 0 ? pass(`${plural(page.outboundLinks, "link")} to outside sources`) : fail("No links to outside sources");
    },
  }),
  pageCheck({
    id: "geo.freshness", family: "geo", tier: "likely", weight: 3, severity: "notice",
    title: "No visible date",
    why: "AI systems favor current information; a published or updated date shows the content is fresh.",
    fix: "Show the published and last-updated dates, and include datePublished/dateModified in the page's structured data.",
    evaluate: ({ page }) => {
      if (page.isHomepage) return na("Homepage");
      const date = page.modified ?? page.published;
      return date ? pass(`Dated ${date}`) : fail("No visible or structured date");
    },
  }),
  pageCheck({
    id: "geo.author", family: "geo", tier: "likely", weight: 3, severity: "notice",
    title: "Article without an author",
    why: "A named author with real expertise is a trust signal for search engines and AI answers.",
    fix: "Show the author's name on articles and include it in the Article structured data.",
    evaluate: ({ page }) => {
      if (page.isHomepage || !isArticle(page)) return na("Not an article");
      return page.author ? pass(`Author: ${page.author}`) : fail("No author shown");
    },
  }),
];
```

- [ ] **Step 4: The rule set** `packages/core/src/scoring/rules-v1/index.ts`

```ts
import type { Rules } from "../types";
import { AEO_CHECKS } from "./aeo";
import { GEO_CHECKS } from "./geo";
import { SEO_CHECKS } from "./seo";

/**
 * Grading rules v1 (spec 2A §5). The owner changes grading here, through a normal code change with tests.
 * Every scan stores this version. A new version (v2) is a new folder; v1 stays so old results stay explainable.
 */
export const RULES_V1: Rules = { version: "v1", checks: [...SEO_CHECKS, ...AEO_CHECKS, ...GEO_CHECKS] };
```

Append to `packages/core/src/index.ts`:

```ts
export { RULES_V1 } from "./scoring/rules-v1";
```

Check count: SEO 17 + AEO 6 + GEO 9 = 32.

- [ ] **Step 5: Verify and commit**

```bash
pnpm --filter @svp/core test && (cd packages/core && npx tsc --noEmit)
git add packages/core && git commit -m "feat(core): rules v1 AEO and GEO checks; training bots are info only"
```

---
### Task 7: Crawler — SSRF guard

**Files:** Create `packages/crawler/src/guard.ts`, `packages/crawler/test/guard.test.ts`

The guard is the security core of the crawler (SECURITY.md, ADR-0010). Hostnames are resolved by **our** lookup at connect time; any private answer refuses the connection; the connection uses the exact address that was checked, so DNS can't be swapped between check and connect (rebinding). IP literals in URLs never reach a lookup, so `assertUrlAllowed` checks them directly.

- [ ] **Step 1: Failing tests** `packages/crawler/test/guard.test.ts`

```ts
import type { LookupAddress } from "node:dns";
import { describe, expect, it } from "vitest";
import { assertUrlAllowed, BlockedAddressError, createGuardedLookup, isAllowedAddress, isBlockedError } from "../src/guard";

describe("isAllowedAddress()", () => {
  it.each(["93.184.216.34", "8.8.8.8", "2606:4700:4700::1111"])("allows public %s", (ip) => {
    expect(isAllowedAddress(ip)).toBe(true);
  });
  it.each([
    "127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1",
    "255.255.255.255", "::1", "::", "fe80::1", "fc00::1", "::ffff:127.0.0.1", "::ffff:10.0.0.1", "not-an-ip",
  ])("blocks %s", (ip) => {
    expect(isAllowedAddress(ip)).toBe(false);
  });
  it("allows loopback only when asked (local/CI), never other private ranges", () => {
    expect(isAllowedAddress("127.0.0.1", true)).toBe(true);
    expect(isAllowedAddress("10.0.0.1", true)).toBe(false);
  });
});

describe("assertUrlAllowed()", () => {
  it.each([
    "http://127.0.0.1/", "http://2130706433/", "http://0177.0.0.1/", "http://[::1]/", "http://[::ffff:169.254.169.254]/",
    "http://169.254.169.254/latest/meta-data", "https://user:pw@example.com/", "ftp://example.com/", "https://example.com:8080/",
  ])("blocks %s", (url) => {
    expect(() => assertUrlAllowed(new URL(url))).toThrow(BlockedAddressError);
  });
  it("allows ordinary sites, and localhost only on a listed port", () => {
    expect(() => assertUrlAllowed(new URL("https://example.com/a"))).not.toThrow();
    expect(() => assertUrlAllowed(new URL("http://localhost:4555/"), { allowLoopbackPorts: [4555] })).not.toThrow();
    expect(() => assertUrlAllowed(new URL("http://localhost:4556/"), { allowLoopbackPorts: [4555] })).toThrow(BlockedAddressError);
  });
});

type Result = { err: Error | null; address: unknown; family?: number };
const run = (lookup: ReturnType<typeof createGuardedLookup>, options: { all?: boolean } = { all: true }) =>
  new Promise<Result>((resolve) => lookup("site.test", options, (err, address, family) => resolve({ err, address, family })));
const answers = (...list: LookupAddress[][]) => {
  const queue = [...list];
  return async () => queue.shift() ?? [];
};

describe("createGuardedLookup()", () => {
  it("refuses a hostname that resolves to a private address", async () => {
    const lookup = createGuardedLookup({ resolve: answers([{ address: "10.0.0.5", family: 4 }]) });
    expect((await run(lookup)).err).toBeInstanceOf(BlockedAddressError);
  });

  it("refuses when any answer is private", async () => {
    const lookup = createGuardedLookup({ resolve: answers([{ address: "93.184.216.34", family: 4 }, { address: "127.0.0.1", family: 4 }]) });
    expect((await run(lookup)).err).toBeInstanceOf(BlockedAddressError);
  });

  it("checks every connection again, so a changed DNS answer is caught (rebinding)", async () => {
    const lookup = createGuardedLookup({ resolve: answers([{ address: "93.184.216.34", family: 4 }], [{ address: "169.254.169.254", family: 4 }]) });
    expect((await run(lookup)).err).toBeNull();
    expect((await run(lookup)).err).toBeInstanceOf(BlockedAddressError);
  });

  it("hands back the checked address so the connection uses it", async () => {
    const lookup = createGuardedLookup({ resolve: answers([{ address: "93.184.216.34", family: 4 }]) });
    expect(await run(lookup, {})).toEqual({ err: null, address: "93.184.216.34", family: 4 });
  });

  it("finds a blocked error wrapped as a cause", () => {
    expect(isBlockedError(new Error("connect failed", { cause: new BlockedAddressError("x") }))).toBe(true);
    expect(isBlockedError(new Error("other"))).toBe(false);
  });
});
```

Run `pnpm --filter @svp/crawler test` → FAIL.

- [ ] **Step 2: Implement** `packages/crawler/src/guard.ts`

```ts
import type { LookupAddress } from "node:dns";
import { lookup as dnsLookup } from "node:dns/promises";
import ipaddr from "ipaddr.js";

export class BlockedAddressError extends Error {
  constructor(what: string) {
    super(`Address not allowed: ${what}`);
    this.name = "BlockedAddressError";
  }
}

export type Resolver = (hostname: string) => Promise<LookupAddress[]>;
export type GuardOptions = {
  /** Local development and CI only (e2e fixture site). Empty in staging and production. */
  allowLoopbackPorts?: readonly number[];
  /** Injected in tests. */
  resolve?: Resolver;
};

const defaultResolve: Resolver = (hostname) => dnsLookup(hostname, { all: true, verbatim: true });
const loopbackAllowed = (opts: GuardOptions) => (opts.allowLoopbackPorts?.length ?? 0) > 0;

/** Only globally routable unicast addresses; IPv4-mapped IPv6 is judged as the IPv4 it carries. */
export function isAllowedAddress(ip: string, allowLoopback = false): boolean {
  if (!ipaddr.isValid(ip)) return false;
  let addr = ipaddr.parse(ip);
  if (addr.kind() === "ipv6" && (addr as ipaddr.IPv6).isIPv4MappedAddress()) addr = (addr as ipaddr.IPv6).toIPv4Address();
  const range = addr.range();
  return range === "unicast" || (allowLoopback && range === "loopback");
}

/** Scheme, credentials, port, and IP-literal checks. Hostnames are checked at connect time by the lookup. */
export function assertUrlAllowed(url: URL, opts: GuardOptions = {}): void {
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new BlockedAddressError(url.protocol);
  if (url.username || url.password) throw new BlockedAddressError("credentials in URL");
  if (url.port && !opts.allowLoopbackPorts?.includes(Number(url.port))) throw new BlockedAddressError(`port ${url.port}`);
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (ipaddr.isValid(host) && !isAllowedAddress(host, loopbackAllowed(opts))) throw new BlockedAddressError(host);
}

type LookupCallback = (err: Error | null, address: string | LookupAddress[], family?: number) => void;

/** For undici's `connect.lookup`: resolve once, refuse any private answer, connect to what was checked. */
export function createGuardedLookup(opts: GuardOptions = {}) {
  const resolve = opts.resolve ?? defaultResolve;
  const allowLoopback = loopbackAllowed(opts);
  return (hostname: string, options: { all?: boolean } | undefined, callback: LookupCallback): void => {
    resolve(hostname)
      .then((addresses) => {
        if (addresses.length === 0) throw Object.assign(new Error(`No address for ${hostname}`), { code: "ENOTFOUND" });
        const bad = addresses.find((a) => !isAllowedAddress(a.address, allowLoopback));
        if (bad) throw new BlockedAddressError(`${hostname} → ${bad.address}`);
        if (options?.all) callback(null, addresses);
        else callback(null, addresses[0]!.address, addresses[0]!.family);
      })
      .catch((err: Error) => callback(err, ""));
  };
}

export function isBlockedError(e: unknown): boolean {
  let cur: unknown = e;
  for (let i = 0; cur && i < 5; i++) {
    if (cur instanceof BlockedAddressError) return true;
    cur = (cur as { cause?: unknown }).cause;
  }
  return false;
}
```

- [ ] **Step 3: Verify and commit**

```bash
pnpm --filter @svp/crawler test && (cd packages/crawler && npx tsc --noEmit)
git add packages/crawler && git commit -m "feat(crawler): SSRF guard with pinned DNS and private-range blocking"
```

---

### Task 8: Crawler — guarded fetcher

**Files:** Create `packages/crawler/src/fetch.ts`, `packages/crawler/test/server.ts`, `packages/crawler/test/fetch.test.ts`

Manual redirects (each hop re-checked), 10 s timeout, 2 MB cap, HTML-only bodies unless text is asked for.

- [ ] **Step 1: Test server helper** `packages/crawler/test/server.ts`

```ts
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import type { GuardOptions } from "../src/guard";

export type Route = { status?: number; headers?: Record<string, string>; body?: string; delayMs?: number };
type Handler = Route | ((req: IncomingMessage, res: ServerResponse) => void);

/** A tiny HTTP server on 127.0.0.1 for crawler tests. */
export async function startServer(routes: Record<string, Handler>) {
  const server = createServer((req, res) => {
    const handler = routes[req.url ?? "/"];
    if (!handler) {
      res.writeHead(404, { "content-type": "text/html" });
      res.end("<!doctype html><title>Not found</title>");
      return;
    }
    if (typeof handler === "function") return handler(req, res);
    const send = () => {
      res.writeHead(handler.status ?? 200, { "content-type": "text/html; charset=utf-8", ...handler.headers });
      res.end(handler.body ?? "");
    };
    if (handler.delayMs) setTimeout(send, handler.delayMs);
    else send();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  return {
    port,
    origin: `http://localhost:${port}`,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

/** Guard options for a test server: loopback on its port, and "localhost" resolved to 127.0.0.1. */
export const loopback = (port: number): GuardOptions => ({
  allowLoopbackPorts: [port],
  resolve: async () => [{ address: "127.0.0.1", family: 4 }],
});
```

- [ ] **Step 2: Failing tests** `packages/crawler/test/fetch.test.ts`

```ts
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createFetcher, FetchError } from "../src/fetch";
import { loopback, startServer } from "./server";

let server: Awaited<ReturnType<typeof startServer>>;
beforeAll(async () => {
  server = await startServer({
    "/": { body: "<!doctype html><title>Home</title>" },
    "/moved": { status: 301, headers: { location: "/" } },
    "/loop": { status: 302, headers: { location: "/loop" } },
    "/metadata": { status: 302, headers: { location: "http://169.254.169.254/latest/meta-data" } },
    "/image": { headers: { "content-type": "image/png" }, body: "PNG" },
    "/robots.txt": { headers: { "content-type": "text/plain" }, body: "User-agent: *" },
    "/huge": { body: "x".repeat(5_000) },
    "/slow": { body: "late", delayMs: 500 },
  });
});
afterAll(() => server.close());

const fetcher = () => createFetcher({ ...loopback(server.port), userAgent: "SVPBot-test", maxBytes: 1_000, timeoutMs: 200 });

describe("createFetcher()", () => {
  it("fetches HTML and follows relative redirects, re-checking each hop", async () => {
    const f = fetcher();
    const res = await f.fetch(`${server.origin}/moved`);
    expect(res).toMatchObject({ status: 200, finalUrl: `${server.origin}/`, body: "<!doctype html><title>Home</title>" });
    await f.close();
  });

  it("stops redirect loops", async () => {
    const f = fetcher();
    await expect(f.fetch(`${server.origin}/loop`)).rejects.toMatchObject({ code: "too_many_redirects" });
    await f.close();
  });

  it("refuses a redirect to the cloud metadata address", async () => {
    const f = fetcher();
    await expect(f.fetch(`${server.origin}/metadata`)).rejects.toMatchObject({ code: "blocked" });
    await f.close();
  });

  it("skips non-HTML bodies unless text is asked for", async () => {
    const f = fetcher();
    expect((await f.fetch(`${server.origin}/image`)).body).toBeNull();
    expect((await f.fetch(`${server.origin}/robots.txt`, "text")).body).toBe("User-agent: *");
    await f.close();
  });

  it("caps response size and time", async () => {
    const f = fetcher();
    await expect(f.fetch(`${server.origin}/huge`)).rejects.toMatchObject({ code: "too_large" });
    await expect(f.fetch(`${server.origin}/slow`)).rejects.toMatchObject({ code: "timeout" });
    await f.close();
  });

  it("refuses hostnames that resolve to private addresses", async () => {
    const f = createFetcher({ userAgent: "SVPBot-test", resolve: async () => [{ address: "10.0.0.1", family: 4 }] });
    const err = await f.fetch("http://intranet.example/").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(FetchError);
    expect(err).toMatchObject({ code: "blocked" });
    await f.close();
  });
});
```

Run `pnpm --filter @svp/crawler test` → FAIL.

- [ ] **Step 3: Implement** `packages/crawler/src/fetch.ts`

```ts
import type { LookupFunction } from "node:net";
import { Agent, request, type Dispatcher } from "undici";
import { assertUrlAllowed, BlockedAddressError, createGuardedLookup, isBlockedError, type GuardOptions } from "./guard";

export type FetchErrorCode = "timeout" | "unreachable" | "too_large" | "too_many_redirects" | "blocked";
export class FetchError extends Error {
  constructor(
    readonly code: FetchErrorCode,
    message?: string,
  ) {
    super(message ?? code);
    this.name = "FetchError";
  }
}

export type FetchOptions = GuardOptions & { userAgent: string; timeoutMs?: number; maxBytes?: number; maxRedirects?: number };
export type FetchedResponse = { url: string; finalUrl: string; status: number; contentType: string; headers: Record<string, string>; body: string | null };

const REDIRECTS = new Set([301, 302, 303, 307, 308]);
export const isHtml = (contentType: string) => /^(?:text\/html|application\/xhtml\+xml)/i.test(contentType);

/** One fetcher per crawl: guarded connections, manual redirects, time and size limits. Call close() when done. */
export function createFetcher(opts: FetchOptions) {
  const timeoutMs = opts.timeoutMs ?? 10_000;
  const maxBytes = opts.maxBytes ?? 2_000_000;
  const maxRedirects = opts.maxRedirects ?? 5;
  const dispatcher = new Agent({
    connect: { lookup: createGuardedLookup(opts) as unknown as LookupFunction, timeout: timeoutMs },
    headersTimeout: timeoutMs,
    bodyTimeout: timeoutMs,
  });

  async function fetchUrl(input: string, want: "html" | "text" = "html"): Promise<FetchedResponse> {
    let current = new URL(input);
    for (let hop = 0; ; hop++) {
      try {
        assertUrlAllowed(current, opts);
      } catch (e) {
        if (e instanceof BlockedAddressError) throw new FetchError("blocked", current.href);
        throw e;
      }
      let res: Dispatcher.ResponseData;
      try {
        res = await request(current, {
          method: "GET",
          dispatcher,
          signal: AbortSignal.timeout(timeoutMs),
          headers: { "user-agent": opts.userAgent, accept: want === "html" ? "text/html,application/xhtml+xml;q=0.9,*/*;q=0.1" : "*/*" },
        });
      } catch (e) {
        throw toFetchError(e);
      }
      const headers = flatten(res.headers);
      if (REDIRECTS.has(res.statusCode) && headers.location) {
        await res.body.dump();
        if (hop >= maxRedirects) throw new FetchError("too_many_redirects");
        current = new URL(headers.location, current);
        continue;
      }
      const contentType = headers["content-type"] ?? "";
      if (want === "html" && !isHtml(contentType)) {
        await res.body.dump();
        return { url: input, finalUrl: current.href, status: res.statusCode, contentType, headers, body: null };
      }
      const body = await readCapped(res.body, maxBytes);
      return { url: input, finalUrl: current.href, status: res.statusCode, contentType, headers, body };
    }
  }

  return { fetch: fetchUrl, close: () => dispatcher.close() };
}
export type Fetcher = ReturnType<typeof createFetcher>;

async function readCapped(body: Dispatcher.ResponseData["body"], max: number): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  try {
    for await (const chunk of body) {
      const buf = Buffer.from(chunk as Uint8Array);
      size += buf.length;
      if (size > max) {
        body.destroy();
        throw new FetchError("too_large");
      }
      chunks.push(buf);
    }
  } catch (e) {
    throw toFetchError(e);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function toFetchError(e: unknown): FetchError {
  if (e instanceof FetchError) return e;
  if (isBlockedError(e)) return new FetchError("blocked");
  const { name = "", code = "" } = (e ?? {}) as { name?: string; code?: string };
  if (name === "TimeoutError" || name === "AbortError" || /TIMEOUT/.test(code)) return new FetchError("timeout");
  return new FetchError("unreachable", e instanceof Error ? e.message : undefined);
}

function flatten(h: Record<string, string | string[] | undefined>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(h)) if (v !== undefined) out[k.toLowerCase()] = Array.isArray(v) ? v.join(", ") : v;
  return out;
}
```

- [ ] **Step 4: Verify and commit**

```bash
pnpm --filter @svp/crawler test && (cd packages/crawler && npx tsc --noEmit)
git add packages/crawler && git commit -m "feat(crawler): guarded fetcher with manual redirects and limits"
```

If `tsc` rejects the `headers` type passed to `flatten`, cast: `flatten(res.headers as Record<string, string | string[] | undefined>)`.

---

### Task 9: Crawler — URLs, robots.txt, sitemaps

**Files:** Create `packages/crawler/src/{urls,robots,sitemap}.ts`, `packages/crawler/test/robots-sitemap.test.ts`

- [ ] **Step 1: Failing tests** `packages/crawler/test/robots-sitemap.test.ts`

```ts
import { describe, expect, it } from "vitest";
import { parseRobots } from "../src/robots";
import { parseSitemap } from "../src/sitemap";
import { isCrawlable, resolveUrl } from "../src/urls";

const ROBOTS = `User-agent: *
Disallow: /private

User-agent: GPTBot
Disallow: /

User-agent: SVPBot
Disallow: /drafts

Sitemap: https://example.com/sitemap_index.xml`;

describe("parseRobots()", () => {
  const robots = parseRobots("https://example.com/robots.txt", ROBOTS, "found");
  it("answers per bot, falling back to *", () => {
    expect(robots.allows("https://example.com/", "GPTBot")).toBe(false);
    expect(robots.allows("https://example.com/", "OAI-SearchBot")).toBe(true);
    expect(robots.allows("https://example.com/private", "Googlebot")).toBe(false);
    expect(robots.allows("https://example.com/drafts/x", "SVPBot")).toBe(false);
    expect(robots.allows("https://example.com/private", "SVPBot")).toBe(true);
  });
  it("lists sitemaps and allows everything when there is no file", () => {
    expect(robots.sitemaps).toEqual(["https://example.com/sitemap_index.xml"]);
    const none = parseRobots("https://example.com/robots.txt", null, "missing");
    expect(none.allows("https://example.com/anything", "GPTBot")).toBe(true);
    expect(none.found).toBe("missing");
  });
});

describe("parseSitemap()", () => {
  it("reads URL sets and sitemap indexes", () => {
    const set = `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc> https://example.com/ </loc></url><url><loc>https://example.com/about</loc></url></urlset>`;
    expect(parseSitemap(set)).toEqual({ urls: ["https://example.com/", "https://example.com/about"], sitemaps: [] });
    const index = `<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><sitemap><loc>https://example.com/post-sitemap.xml</loc></sitemap></sitemapindex>`;
    expect(parseSitemap(index)).toEqual({ urls: [], sitemaps: ["https://example.com/post-sitemap.xml"] });
  });
});

describe("URL helpers", () => {
  it("resolves links and drops fragments and non-web schemes", () => {
    expect(resolveUrl("/a#b", "https://example.com/x/")).toBe("https://example.com/a");
    expect(resolveUrl("mailto:hi@example.com", "https://example.com/")).toBeNull();
    expect(resolveUrl("http://[bad", "https://example.com/")).toBeNull();
  });
  it("crawls pages, not files or query-string variants", () => {
    expect(isCrawlable("https://example.com/about")).toBe(true);
    expect(isCrawlable("https://example.com/brochure.pdf")).toBe(false);
    expect(isCrawlable("https://example.com/?p=12")).toBe(false);
  });
});
```

Run → FAIL.

- [ ] **Step 2: Implement**

`packages/crawler/src/urls.ts`:

```ts
const FILE_EXTENSIONS = /\.(?:jpe?g|png|gif|webp|avif|svg|ico|pdf|zip|gz|mp4|mp3|webm|mov|css|js|json|xml|txt|docx?|xlsx?|pptx?)$/i;

/** Absolute http(s) URL without its fragment, or null. */
export function resolveUrl(href: string, base: string): string | null {
  try {
    const url = new URL(href, base);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    url.hash = "";
    return url.href;
  } catch {
    return null;
  }
}

/** Pages only: no query-string variants (filters, tracking, pagination) and no files. */
export function isCrawlable(input: string): boolean {
  const url = new URL(input);
  return !url.search && !FILE_EXTENSIONS.test(url.pathname);
}
```

`packages/crawler/src/robots.ts`:

```ts
import robotsParser from "robots-parser";

export type Robots = { found: "found" | "missing" | "error"; allows(url: string, agent: string): boolean; sitemaps: string[] };

/** No file (or an unreadable one) allows everything, as search engines treat it. */
export function parseRobots(robotsUrl: string, text: string | null, found: Robots["found"]): Robots {
  const parser = text ? robotsParser(robotsUrl, text) : null;
  return {
    found,
    allows: (url, agent) => parser?.isAllowed(url, agent) ?? true,
    sitemaps: parser?.getSitemaps() ?? [],
  };
}
```

`packages/crawler/src/sitemap.ts`:

```ts
import * as cheerio from "cheerio";

export function parseSitemap(xml: string): { urls: string[]; sitemaps: string[] } {
  const $ = cheerio.load(xml, { xml: true });
  const locs = (selector: string) =>
    $(selector)
      .map((_, el) => $(el).text().trim())
      .get()
      .filter(Boolean);
  return { urls: locs("urlset > url > loc").slice(0, 5_000), sitemaps: locs("sitemapindex > sitemap > loc").slice(0, 50) };
}
```

- [ ] **Step 3: Verify and commit**

```bash
pnpm --filter @svp/crawler test && (cd packages/crawler && npx tsc --noEmit)
git add packages/crawler && git commit -m "feat(crawler): robots.txt, sitemap, and URL helpers"
```

If `tsc` reports no default export for `robots-parser`, use `import robotsParser = require("robots-parser")` is **not** allowed under `verbatimModuleSyntax`; instead keep the default import and confirm `esModuleInterop` is on (it is, in `tsconfig.base.json`).

---

### Task 10: Crawler — page facts from HTML

**Files:** Create `packages/crawler/src/extract.ts`, `packages/crawler/test/extract.test.ts`

- [ ] **Step 1: Failing tests** `packages/crawler/test/extract.test.ts`

```ts
import { describe, expect, it } from "vitest";
import { emptyPage, extractPage } from "../src/extract";

const URL_ = "https://northwind.test/guides/leaking-tap";
const input = { url: URL_, finalUrl: URL_, status: 200, isHomepage: false, xRobotsTag: null };

const ARTICLE = `<!doctype html><html lang="en-GB"><head>
<title> Fix a leaking tap | Northwind </title>
<meta name="Description" content="How to fix a leaking tap in five steps.">
<meta name="viewport" content="width=device-width">
<meta property="og:type" content="article">
<meta name="author" content="Meta Author">
<link rel="canonical" href="/guides/leaking-tap">
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":["BlogPosting"],"datePublished":"2026-03-01","dateModified":"2026-04-02","author":{"@type":"Person","name":"Jordan Lee"}},{"@type":"Organization","name":"Northwind","url":"https://northwind.test/","sameAs":["https://x.com/nw","https://facebook.com/nw"]}]}</script>
<script type="application/ld+json">{ not json</script>
</head><body>
<header><nav><a href="/">Home</a><a href="/guides">Guides</a></nav></header>
<main>
<h1>Fix a leaking tap</h1>
<p>Turn off the water, swap the washer, and turn it back on.</p>
<h2>Why does a tap drip?</h2>
<p>A worn washer lets water past the valve seat.</p>
<h4>Tools</h4>
<ul><li>Spanner</li><li>Washer</li></ul>
<p>About 12% of household water is lost to leaks, costing $90 a year. <q>Small drips add up</q>, says <a href="https://www.epa.gov/watersense">the EPA</a>.</p>
<img src="a.jpg" alt="A tap"><img src="b.jpg" alt=""><img src="c.jpg">
<a href="/guides/next">Next guide</a>
</main>
<footer>Footer words should not count</footer>
</body></html>`;

describe("extractPage()", () => {
  const { facts, links } = extractPage(ARTICLE, input);

  it("reads the head", () => {
    expect(facts).toMatchObject({
      title: "Fix a leaking tap | Northwind",
      metaDescription: "How to fix a leaking tap in five steps.",
      canonical: URL_,
      lang: "en-GB",
      viewport: true,
      noindex: false,
      ogType: "article",
    });
  });

  it("reads headings, questions, and the answer paragraphs that follow them", () => {
    expect(facts.headings).toEqual([
      { level: 1, text: "Fix a leaking tap" },
      { level: 2, text: "Why does a tap drip?" },
      { level: 4, text: "Tools" },
    ]);
    expect(facts.questionHeadings).toEqual(["Why does a tap drip?"]);
    expect(facts.answerParagraphWords).toEqual([12, 9]);
    expect(facts.listsAndTables).toBe(1);
  });

  it("reads JSON-LD, including @graph, and counts blocks that don't parse", () => {
    expect(facts.jsonLd.types).toEqual(expect.arrayContaining(["BlogPosting", "Organization"]));
    expect(facts.jsonLd.parseErrors).toBe(1);
    expect(facts.jsonLd.organization).toEqual({ name: true, url: true, sameAs: 2 });
    expect(facts).toMatchObject({ published: "2026-03-01", modified: "2026-04-02", author: "Jordan Lee" });
  });

  it("counts images, facts, quotations, and links", () => {
    expect(facts.images).toEqual({ total: 3, withAlt: 2 });
    expect(facts.statistics).toBe(2);
    expect(facts.quotations).toBe(1);
    expect(facts.outboundLinks).toBe(1);
    expect(links).toEqual([
      { url: "https://northwind.test/", inNav: true },
      { url: "https://northwind.test/guides", inNav: true },
      { url: "https://northwind.test/guides/next", inNav: false },
    ]);
    expect(facts.internalLinks.every((l) => l.status === null)).toBe(true);
  });

  it("counts only main text: not navigation, header, footer, or scripts", () => {
    const html = "<html><body><nav>one two</nav><p>three four five</p><footer>six</footer><script>seven eight</script></body></html>";
    expect(extractPage(html, input).facts.wordCount).toBe(3);
    expect(extractPage("<ul><li>alpha</li><li>beta</li></ul>", input).facts.wordCount).toBe(2);
  });

  it("detects noindex from meta tags and the X-Robots-Tag header", () => {
    expect(extractPage('<meta name="robots" content="noindex, follow">', input).facts.noindex).toBe(true);
    expect(extractPage('<meta name="googlebot" content="none">', input).facts.noindex).toBe(true);
    expect(extractPage("<p>hi</p>", { ...input, xRobotsTag: "noindex" }).facts.noindex).toBe(true);
  });

  it("emptyPage() gives neutral facts for pages that didn't load", () => {
    expect(emptyPage({ ...input, status: 404 })).toMatchObject({ status: 404, title: null, wordCount: 0, internalLinks: [] });
  });
});
```

Run → FAIL.

- [ ] **Step 2: Implement** `packages/crawler/src/extract.ts`

```ts
import { isOrganizationType, sameSite, type OrganizationFacts, type PageFacts } from "@svp/core";
import * as cheerio from "cheerio";
import { resolveUrl } from "./urls";

export type ExtractInput = { url: string; finalUrl: string; status: number; isHomepage: boolean; xRobotsTag: string | null };
export type ExtractedLink = { url: string; inNav: boolean };

const QUESTION = /\?\s*$|^(?:who|what|when|where|why|how|which|can|could|does|do|is|are|should|will|would)\b/i;
/** Currency amounts, percentages, numbers with thousands separators, decimals. */
const STATISTIC = /[$€£]\s?\d+(?:[.,]\d+)*|\b\d+(?:[.,]\d+)?\s?%|\b\d{1,3}(?:,\d{3})+\b|\b\d+\.\d+\b/g;
const HEADINGS = "h1, h2, h3, h4, h5, h6";

const collapse = (s: string) => s.replace(/\s+/g, " ").trim();
export const countWords = (s: string) => s.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

export function emptyPage(input: ExtractInput): PageFacts {
  return {
    url: input.url, finalUrl: input.finalUrl, status: input.status, isHomepage: input.isHomepage,
    noindex: false, googlebotAllowed: true, canonical: null, inSitemap: null, lang: null, viewport: false,
    title: null, metaDescription: null, headings: [], wordCount: 0, questionHeadings: [], answerParagraphWords: [],
    listsAndTables: 0, images: { total: 0, withAlt: 0 }, internalLinks: [], outboundLinks: 0,
    jsonLd: { types: [], parseErrors: 0, organization: null }, ogType: null, published: null, modified: null,
    author: null, statistics: 0, quotations: 0,
  };
}

/** HTML → compact facts. Short strings only; the HTML itself is never kept. */
export function extractPage(html: string, input: ExtractInput): { facts: PageFacts; links: ExtractedLink[] } {
  const $ = cheerio.load(html);
  const meta = (selector: string) => collapse($(selector).first().attr("content") ?? "") || null;

  const robots = [meta('meta[name="robots" i]'), meta('meta[name="googlebot" i]'), input.xRobotsTag ?? ""].join(" ").toLowerCase();
  const canonicalHref = $('link[rel="canonical" i]').first().attr("href");
  const headingEls = $(HEADINGS).toArray();
  const headings = headingEls.map((el) => ({ level: Number(String($(el).prop("tagName")).slice(1)), text: collapse($(el).text()).slice(0, 200) }));
  const questionIdx = headings.flatMap((h, i) => (QUESTION.test(h.text) ? [i] : []));

  const answerParagraphWords: number[] = [];
  for (const el of [$("h1").first(), ...questionIdx.map((i) => $(headingEls[i]!))]) {
    if (!el.length) continue;
    const p = el.nextAll().slice(0, 3).filter("p").first();
    if (p.length) answerParagraphWords.push(countWords(p.text()));
  }

  // Main text: drop chrome and code, separate block text so words don't run together.
  const content = cheerio.load(html);
  content("script, style, noscript, template, svg, nav, header, footer, aside").remove();
  const root = content("main").first().length ? content("main").first() : content("body");
  root.find("*").append(" ");
  const text = collapse(root.text());

  const links: ExtractedLink[] = [];
  const seen = new Set<string>();
  $("a[href]").each((_, el) => {
    const url = resolveUrl($(el).attr("href") ?? "", input.finalUrl);
    if (!url || !sameSite(url, input.finalUrl) || seen.has(url)) return;
    seen.add(url);
    links.push({ url, inNav: $(el).closest("nav, header").length > 0 });
  });
  let outboundLinks = 0;
  root.find("a[href]").each((_, el) => {
    const url = resolveUrl(content(el).attr("href") ?? "", input.finalUrl);
    if (url && !sameSite(url, input.finalUrl)) outboundLinks++;
  });

  const ld = readJsonLd($);
  const images = $("img");
  const facts: PageFacts = {
    ...emptyPage(input),
    noindex: /\b(?:noindex|none)\b/.test(robots),
    canonical: canonicalHref ? resolveUrl(canonicalHref, input.finalUrl) : null,
    lang: str($("html").attr("lang")),
    viewport: $('meta[name="viewport" i]').length > 0,
    title: collapse($("title").first().text()) || null,
    metaDescription: meta('meta[name="description" i]'),
    headings,
    wordCount: countWords(text),
    questionHeadings: questionIdx.map((i) => headings[i]!.text),
    answerParagraphWords,
    listsAndTables: root.find("ul, ol, table").length,
    images: { total: images.length, withAlt: images.filter((_, el) => $(el).attr("alt") !== undefined).length },
    internalLinks: links.slice(0, 200).map((l) => ({ url: l.url, status: null })),
    outboundLinks,
    jsonLd: { types: ld.types, parseErrors: ld.parseErrors, organization: ld.organization },
    ogType: meta('meta[property="og:type" i]'),
    published: ld.published ?? meta('meta[property="article:published_time" i]') ?? str($("time[datetime]").first().attr("datetime")),
    modified: ld.modified ?? meta('meta[property="article:modified_time" i]'),
    author: ld.author ?? meta('meta[name="author" i]') ?? (collapse($('[rel="author"], [itemprop="author"]').first().text()) || null),
    statistics: Math.min(50, text.match(STATISTIC)?.length ?? 0),
    quotations: root.find("blockquote, q").length,
  };
  return { facts, links };
}

type JsonLdSummary = {
  types: string[];
  parseErrors: number;
  organization: OrganizationFacts | null;
  published: string | null;
  modified: string | null;
  author: string | null;
};

function readJsonLd($: cheerio.CheerioAPI): JsonLdSummary {
  const types = new Set<string>();
  const acc: JsonLdSummary = { types: [], parseErrors: 0, organization: null, published: null, modified: null, author: null };
  const authorName = (v: unknown): string | null => {
    if (Array.isArray(v)) return authorName(v[0]);
    if (v && typeof v === "object") return str((v as Record<string, unknown>).name);
    return str(v);
  };
  const visit = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node || typeof node !== "object") return;
    const n = node as Record<string, unknown>;
    if (Array.isArray(n["@graph"])) (n["@graph"] as unknown[]).forEach(visit);
    const nodeTypes = ([] as unknown[]).concat(n["@type"] ?? []).filter((t): t is string => typeof t === "string");
    nodeTypes.forEach((t) => types.add(t));
    if (!acc.organization && nodeTypes.some(isOrganizationType)) {
      acc.organization = {
        name: Boolean(str(n.name)),
        url: Boolean(str(n.url)),
        sameAs: ([] as unknown[]).concat(n.sameAs ?? []).filter((s) => typeof s === "string").length,
      };
    }
    acc.published ??= str(n.datePublished);
    acc.modified ??= str(n.dateModified);
    acc.author ??= authorName(n.author);
  };
  $('script[type="application/ld+json" i]').each((_, el) => {
    try {
      visit(JSON.parse($(el).text()));
    } catch {
      acc.parseErrors++;
    }
  });
  return { ...acc, types: [...types] };
}
```

- [ ] **Step 3: Verify and commit**

```bash
pnpm --filter @svp/crawler test && (cd packages/crawler && npx tsc --noEmit)
git add packages/crawler && git commit -m "feat(crawler): extract compact page facts from HTML"
```

If a word-count or answer-paragraph expectation is off by one, check the HTML against the rule in the test name (main text only, block text separated), fix the code, not the number.

---

### Task 11: Crawler — fixture site and crawl orchestration

**Files:** Create `packages/crawler/test/fixture-site.ts`, `packages/crawler/test/fixtures/site/*`, `packages/crawler/src/crawl.ts`, `packages/crawler/test/crawl.test.ts`; modify `packages/crawler/src/index.ts`

The fixture site is a small plumbing business with known problems. It is reused by the scoring snapshot (Task 12), the e2e test (Task 19), and calibration as a sanity reference. `{{origin}}` is replaced by the server's origin.

- [ ] **Step 1: Fixture server** `packages/crawler/test/fixture-site.ts`

```ts
import { readdirSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { extname, join, relative } from "node:path";

const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".txt": "text/plain; charset=utf-8", ".xml": "application/xml" };

function routesFrom(dir: string): Map<string, string> {
  const routes = new Map<string, string>();
  const walk = (d: string) => {
    for (const name of readdirSync(d)) {
      const full = join(d, name);
      if (statSync(full).isDirectory()) {
        walk(full);
        continue;
      }
      const rel = `/${relative(dir, full).split("\\").join("/")}`;
      routes.set(rel === "/index.html" ? "/" : rel.endsWith(".html") ? rel.slice(0, -5) : rel, full);
    }
  };
  walk(dir);
  return routes;
}

/** Serves the fixture site: "/about" → about.html; "{{origin}}" → this server's origin. Unknown paths 404. */
export async function startFixtureSite(dir: string, port = 0, host?: string) {
  const routes = routesFrom(dir);
  const server = createServer((req, res) => {
    const file = routes.get((req.url ?? "/").split("?")[0]!);
    if (!file) {
      res.writeHead(404, { "content-type": TYPES[".html"] });
      res.end("<!doctype html><title>Not found</title><h1>Not found</h1>");
      return;
    }
    res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
    res.end(readFileSync(file, "utf8").replaceAll("{{origin}}", `http://${req.headers.host}`));
  });
  await new Promise<void>((resolve) => (host ? server.listen(port, host, resolve) : server.listen(port, resolve)));
  const actual = (server.address() as AddressInfo).port;
  return {
    port: actual,
    origin: `http://localhost:${actual}`,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
```

- [ ] **Step 2: Fixture files** in `packages/crawler/test/fixtures/site/`

`robots.txt`:

```
User-agent: *
Disallow: /private

User-agent: GPTBot
Disallow: /

User-agent: CCBot
Disallow: /

Sitemap: {{origin}}/sitemap.xml
```

`sitemap.xml`:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>{{origin}}/</loc></url>
  <url><loc>{{origin}}/about</loc></url>
  <url><loc>{{origin}}/services</loc></url>
  <url><loc>{{origin}}/blog/first-post</loc></url>
  <url><loc>{{origin}}/contact</loc></url>
</urlset>
```

`index.html` (homepage: good head and identity; an image without alt; a broken link; thin text):

```html
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Northwind Plumbing: Repairs in Springfield</title>
<meta name="description" content="Licensed plumbers in Springfield for leaks, water heaters, and drains. Same-day repairs and upfront prices.">
<link rel="canonical" href="{{origin}}/">
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"Plumber","name":"Northwind Plumbing","url":"{{origin}}/","sameAs":["https://www.facebook.com/northwind","https://www.linkedin.com/company/northwind"]},{"@type":"WebSite","name":"Northwind Plumbing","url":"{{origin}}/"}]}</script>
</head>
<body>
<header><nav><a href="/">Home</a> <a href="/about">About</a> <a href="/services">Services</a> <a href="/blog/first-post">Blog</a> <a href="/private">Staff</a></nav></header>
<main>
<h1>Plumbing repairs in Springfield</h1>
<p>We fix leaks, water heaters, and blocked drains the same day, with the price agreed before we start.</p>
<h2>How fast can you come out?</h2>
<p>Most calls get a plumber within two hours on business days.</p>
<ul><li>Leak repairs</li><li>Water heaters</li><li>Drain cleaning</li></ul>
<img src="/team.jpg" alt="Our three plumbers outside the van">
<img src="/van.jpg">
<p>Read our <a href="/missing">service guarantee</a> or the <a href="https://www.epa.gov/watersense">EPA WaterSense guide</a>.</p>
</main>
<footer><p>Northwind Plumbing, 12 Main St, Springfield</p></footer>
</body>
</html>
```

`about.html` (no lang, no viewport, no structured data):

```html
<!doctype html>
<html>
<head>
<meta charset="utf-8">
<title>About Northwind Plumbing</title>
<meta name="description" content="Family-run plumbers serving Springfield since 1998, licensed and insured, with three full-time staff.">
<link rel="canonical" href="{{origin}}/about">
</head>
<body>
<header><nav><a href="/">Home</a> <a href="/services">Services</a></nav></header>
<main><h1>About us</h1><p>Family-run since 1998. Licensed and insured.</p></main>
</body>
</html>
```

`services.html` (no meta description, two H1s, a skipped heading level, a long opening paragraph):

```html
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Plumbing services</title>
<link rel="canonical" href="{{origin}}/services">
</head>
<body>
<header><nav><a href="/">Home</a> <a href="/about">About</a> <a href="/contact">Contact</a></nav></header>
<main>
<h1>Services</h1>
<p>Our team handles almost every plumbing job a home or small business can have, from a dripping kitchen tap to a full bathroom refit, including water heater installation and servicing, drain unblocking with cameras and jetting, leak detection behind walls and under floors, and emergency repairs at night and on weekends, always with clear written quotes, tidy work, and a twelve month guarantee on parts and labour so you are never left guessing about costs.</p>
<h1>Emergency plumbing</h1>
<h3>Burst pipes</h3>
<p>Call any time.</p>
</main>
</body>
</html>
```

`blog/first-post.html` (a dated, authored article with facts and sources):

```html
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>How to stop a dripping tap: a plumber's guide</title>
<meta name="description" content="Why taps drip, how much water a drip wastes, and how to fix it yourself in about twenty minutes.">
<meta property="og:type" content="article">
<link rel="canonical" href="{{origin}}/blog/first-post">
<script type="application/ld+json">{"@context":"https://schema.org","@type":"BlogPosting","headline":"How to stop a dripping tap","datePublished":"2026-08-04","dateModified":"2026-09-12","author":{"@type":"Person","name":"Dana Whitfield"}}</script>
</head>
<body>
<header><nav><a href="/">Home</a> <a href="/services">Services</a></nav></header>
<main>
<article>
<h1>How to stop a dripping tap</h1>
<p>Most dripping taps need a new washer or cartridge, a job that takes about twenty minutes.</p>
<p>By Dana Whitfield, published <time datetime="2026-08-04">4 August 2026</time>.</p>
<h2>Why does a tap drip?</h2>
<p>A tap drips when the rubber washer or ceramic cartridge inside it wears out. Every time you turn the handle, the washer is squeezed against the valve seat, and after a few thousand turns it hardens, cracks, or loses its shape. Hard water speeds this up because mineral deposits build up on the seat and stop the washer from sealing. Old taps with compression valves are the most common culprits, but modern mixer taps can drip too when their cartridges fail.</p>
<h2>How much water does a drip waste?</h2>
<p>More than most people expect. The EPA estimates that household leaks waste nearly 10,000 gallons of water a year in the average home, and that 10% of homes have leaks wasting 90 gallons or more every day. A tap dripping once a second wastes over 3,000 gallons a year on its own.</p>
<blockquote>Fixing easily corrected household leaks can save homeowners about 10% on their water bills.</blockquote>
<p>Source: <a href="https://www.epa.gov/watersense/fix-leak-week">EPA WaterSense, Fix a Leak Week</a>.</p>
<h2>How do I fix it?</h2>
<ol><li>Turn off the water supply under the sink.</li><li>Remove the handle and unscrew the valve.</li><li>Replace the washer or cartridge with a matching part.</li><li>Reassemble the tap and turn the water back on slowly.</li></ol>
<p>If the tap still drips after a new washer, the valve seat may be damaged and need re-grinding, or the whole tap may need replacing. That is a good moment to call a plumber, especially if the tap is old or the shut-off valve under the sink is stiff or seized, because forcing it can cause a much bigger leak than the one you started with.</p>
</article>
</main>
</body>
</html>
```

`contact.html` (hidden from search):

```html
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Contact Northwind Plumbing</title>
</head>
<body><main><h1>Contact</h1><p>Call 555-0100.</p></main></body>
</html>
```

`private.html`:

```html
<!doctype html>
<html lang="en"><head><title>Staff only</title></head><body><p>Staff rota.</p></body></html>
```

- [ ] **Step 3: Failing tests** `packages/crawler/test/crawl.test.ts`

```ts
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CrawlError, crawlSite, type CrawlOptions, type CrawlProgress } from "../src/crawl";
import { startFixtureSite } from "./fixture-site";
import { loopback, startServer } from "./server";

const SITE_DIR = fileURLToPath(new URL("./fixtures/site", import.meta.url));
let site: Awaited<ReturnType<typeof startFixtureSite>>;
beforeAll(async () => {
  site = await startFixtureSite(SITE_DIR, 0, "127.0.0.1");
});
afterAll(() => site.close());

const options = (port: number, extra: Partial<CrawlOptions> = {}): CrawlOptions => ({ ...loopback(port), pageCap: 10, budgetMs: 20_000, botInfoUrl: "https://app.test/bot", delayMs: 0, ...extra });
const path = (u: string) => new URL(u).pathname;

describe("crawlSite() on the fixture site", () => {
  it("visits the homepage, its navigation, its other links, then the sitemap; never robots-disallowed pages", async () => {
    const progress: CrawlProgress[] = [];
    const { site: facts, pages } = await crawlSite(`${site.origin}/`, options(site.port, { onProgress: (p) => void progress.push(p) }));
    expect(pages.map((p) => path(p.finalUrl))).toEqual(["/", "/about", "/services", "/blog/first-post", "/missing", "/contact"]);
    expect(facts).toMatchObject({ origin: site.origin, https: false, robotsTxt: "found", llmsTxt: false, pagesFound: 6, pagesFetched: 6, partial: false });
    expect(facts.sitemap).toEqual({ found: true, urlCount: 5 });
    expect(progress.at(-1)).toEqual({ found: 6, done: 6 });
  });

  it("records robots.txt rules for AI bots, sitemap membership, and link status", async () => {
    const { site: facts, pages } = await crawlSite(`${site.origin}/`, options(site.port));
    expect(facts.aiSearchBots).toEqual({ "OAI-SearchBot": true, "Claude-SearchBot": true, PerplexityBot: true });
    expect(facts.aiTrainingBots).toMatchObject({ GPTBot: false, CCBot: false, ClaudeBot: true });
    const byPath = Object.fromEntries(pages.map((p) => [path(p.finalUrl), p]));
    expect(byPath["/missing"]?.status).toBe(404);
    expect(byPath["/missing"]?.inSitemap).toBe(false);
    expect(byPath["/contact"]?.noindex).toBe(true);
    expect(byPath["/"]?.inSitemap).toBe(true);
    const links = Object.fromEntries(byPath["/"]!.internalLinks.map((l) => [path(l.url), l.status]));
    expect(links).toMatchObject({ "/about": 200, "/missing": 404, "/private": null });
  });

  it("stops at the page cap and marks short crawls as partial", async () => {
    const capped = await crawlSite(`${site.origin}/`, options(site.port, { pageCap: 3 }));
    expect(capped.pages).toHaveLength(3);
    expect(capped.site.partial).toBe(false);
    const rushed = await crawlSite(`${site.origin}/`, options(site.port, { budgetMs: 0 }));
    expect(rushed.pages).toHaveLength(1);
    expect(rushed.site.partial).toBe(true);
  });
});

describe("crawlSite() failures", () => {
  it("reports robots_disallowed, not_html, unreachable, and blocked_address", async () => {
    const server = await startServer({
      "/": { body: "<title>hi</title>" },
      "/robots.txt": { headers: { "content-type": "text/plain" }, body: "User-agent: SVPBot\nDisallow: /" },
      "/file": { headers: { "content-type": "application/pdf" }, body: "%PDF" },
    });
    await expect(crawlSite(`${server.origin}/`, options(server.port))).rejects.toMatchObject({ code: "robots_disallowed" });
    await expect(crawlSite(`${server.origin}/file`, options(server.port))).rejects.toMatchObject({ code: "not_html" });
    await server.close();
    await expect(crawlSite(`${server.origin}/`, options(server.port))).rejects.toMatchObject({ code: "unreachable" });
    const err = await crawlSite("http://169.254.169.254/", options(server.port)).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(CrawlError);
    expect(err).toMatchObject({ code: "blocked_address" });
  });
});
```

Run `pnpm --filter @svp/crawler test` → FAIL.

- [ ] **Step 4: Implement** `packages/crawler/src/crawl.ts`

```ts
import { AI_SEARCH_BOTS, AI_TRAINING_BOTS, CRAWLER_BOT, sameSite, urlKey, type PageFacts, type PublicScanError, type SiteFacts } from "@svp/core";
import { emptyPage, extractPage, type ExtractedLink } from "./extract";
import { createFetcher, FetchError, isHtml, type Fetcher, type FetchedResponse } from "./fetch";
import type { GuardOptions } from "./guard";
import { parseRobots, type Robots } from "./robots";
import { parseSitemap } from "./sitemap";
import { isCrawlable } from "./urls";

export { CRAWLER_BOT };
export const userAgent = (botInfoUrl: string) => `Mozilla/5.0 (compatible; ${CRAWLER_BOT}/1.0; +${botInfoUrl})`;

export class CrawlError extends Error {
  constructor(readonly code: Exclude<PublicScanError, "internal">) {
    super(code);
    this.name = "CrawlError";
  }
}

export type CrawlProgress = { found: number; done: number };
export type CrawlOptions = GuardOptions & {
  pageCap: number;
  /** Total crawl time; pages not fetched in time make the result partial. */
  budgetMs: number;
  botInfoUrl: string;
  timeoutMs?: number;
  maxBytes?: number;
  /** Pages fetched at once from the site (politeness). */
  concurrency?: number;
  /** Pause between batches (politeness). */
  delayMs?: number;
  onProgress?: (p: CrawlProgress) => void | Promise<void>;
};
export type CrawlOutput = { site: SiteFacts; pages: PageFacts[] };

const key = (u: string) => {
  try {
    return urlKey(u);
  } catch {
    return u;
  }
};
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function crawlSite(start: string, opts: CrawlOptions): Promise<CrawlOutput> {
  const deadline = Date.now() + opts.budgetMs;
  const fetcher = createFetcher({ ...opts, userAgent: userAgent(opts.botInfoUrl) });
  try {
    const home = await fetchHome(fetcher, start);
    const origin = new URL(home.finalUrl).origin;
    const robots = await loadRobots(fetcher, origin);
    if (!robots.allows(home.finalUrl, CRAWLER_BOT)) throw new CrawlError("robots_disallowed");
    const sitemap = await loadSitemap(fetcher, origin, robots);
    const llmsTxt = await isTextFile(fetcher, `${origin}/llms.txt`);

    const homepage = extractPage(home.body!, { url: start, finalUrl: home.finalUrl, status: home.status, isHomepage: true, xRobotsTag: home.headers["x-robots-tag"] ?? null });
    const queue = candidates(home.finalUrl, homepage.links, sitemap.urls, robots);
    const pagesFound = 1 + queue.length;
    const target = Math.min(pagesFound, opts.pageCap);
    const pages: PageFacts[] = [homepage.facts];
    let done = 1;
    await opts.onProgress?.({ found: target, done });

    const batchSize = opts.concurrency ?? 2;
    const toFetch = queue.slice(0, opts.pageCap - 1);
    for (let i = 0; i < toFetch.length && Date.now() < deadline; i += batchSize) {
      const batch = toFetch.slice(i, i + batchSize);
      const results = await Promise.all(batch.map((url) => fetchPage(fetcher, url, origin)));
      for (const page of results) if (page) pages.push(page);
      done += batch.length;
      await opts.onProgress?.({ found: target, done: Math.min(done, target) });
      if (i + batchSize < toFetch.length) await sleep(opts.delayMs ?? 250);
    }

    await checkInternalLinks(fetcher, pages, robots, deadline);
    const sitemapKeys = new Set(sitemap.urls.map(key));
    for (const page of pages) {
      page.googlebotAllowed = robots.allows(page.finalUrl, "Googlebot");
      page.inSitemap = sitemap.found ? sitemapKeys.has(key(page.finalUrl)) : null;
    }

    const allowed = <T extends string>(bots: readonly T[]) => Object.fromEntries(bots.map((b) => [b, robots.allows(home.finalUrl, b)])) as Record<T, boolean>;
    const site: SiteFacts = {
      origin,
      https: origin.startsWith("https:"),
      robotsTxt: robots.found,
      aiSearchBots: allowed(AI_SEARCH_BOTS),
      aiTrainingBots: allowed(AI_TRAINING_BOTS),
      sitemap: { found: sitemap.found, urlCount: sitemap.urls.length },
      llmsTxt,
      pagesFound,
      pagesFetched: pages.length,
      partial: pages.length < target,
    };
    return { site, pages };
  } finally {
    await fetcher.close();
  }
}

async function fetchHome(fetcher: Fetcher, url: string): Promise<FetchedResponse> {
  let res: FetchedResponse;
  try {
    res = await fetcher.fetch(url);
  } catch (e) {
    if (e instanceof FetchError) throw new CrawlError(e.code === "blocked" ? "blocked_address" : e.code === "timeout" ? "timeout" : "unreachable");
    throw e;
  }
  if (res.status >= 400) throw new CrawlError("unreachable");
  if (!isHtml(res.contentType) || res.body === null) throw new CrawlError("not_html");
  return res;
}

/** A page result, or null when the address isn't a page of this site (non-HTML, off-site redirect, refused). */
async function fetchPage(fetcher: Fetcher, url: string, origin: string): Promise<PageFacts | null> {
  let res: FetchedResponse;
  try {
    res = await fetcher.fetch(url);
  } catch (e) {
    if (e instanceof FetchError && e.code === "blocked") return null;
    return emptyPage({ url, finalUrl: url, status: 0, isHomepage: false, xRobotsTag: null });
  }
  if (!sameSite(res.finalUrl, origin)) return null;
  if (res.status !== 200) return emptyPage({ url, finalUrl: res.finalUrl, status: res.status, isHomepage: false, xRobotsTag: null });
  if (res.body === null) return null;
  return extractPage(res.body, { url, finalUrl: res.finalUrl, status: res.status, isHomepage: false, xRobotsTag: res.headers["x-robots-tag"] ?? null }).facts;
}

/** Navigation links first, then other homepage links, then the sitemap. Same site, pages only, allowed for us. */
function candidates(homeUrl: string, links: ExtractedLink[], sitemapUrls: string[], robots: Robots): string[] {
  const seen = new Set([key(homeUrl)]);
  const out: string[] = [];
  const add = (u: string) => {
    if (!sameSite(u, homeUrl) || !isCrawlable(u) || !robots.allows(u, CRAWLER_BOT)) return;
    const k = key(u);
    if (seen.has(k)) return;
    seen.add(k);
    out.push(u);
  };
  links.filter((l) => l.inNav).forEach((l) => add(l.url));
  links.filter((l) => !l.inNav).forEach((l) => add(l.url));
  sitemapUrls.forEach(add);
  return out;
}

async function loadRobots(fetcher: Fetcher, origin: string): Promise<Robots> {
  const url = `${origin}/robots.txt`;
  try {
    const res = await fetcher.fetch(url, "text");
    if (res.status === 200 && res.body !== null) return parseRobots(url, res.body, "found");
    return parseRobots(url, null, res.status >= 500 ? "error" : "missing");
  } catch {
    return parseRobots(url, null, "error");
  }
}

async function loadSitemap(fetcher: Fetcher, origin: string, robots: Robots): Promise<{ found: boolean; urls: string[] }> {
  const first = robots.sitemaps.find((u) => sameSite(u, origin)) ?? `${origin}/sitemap.xml`;
  const xml = await readText(fetcher, first);
  if (!xml) return { found: false, urls: [] };
  const parsed = parseSitemap(xml);
  const urls = [...parsed.urls];
  for (const child of parsed.sitemaps.filter((u) => sameSite(u, origin)).slice(0, 2)) {
    const childXml = await readText(fetcher, child);
    if (childXml) urls.push(...parseSitemap(childXml).urls);
  }
  return { found: parsed.urls.length > 0 || parsed.sitemaps.length > 0, urls: urls.slice(0, 5_000) };
}

async function readText(fetcher: Fetcher, url: string): Promise<string | null> {
  try {
    const res = await fetcher.fetch(url, "text");
    return res.status === 200 ? res.body : null;
  } catch {
    return null;
  }
}

/** True only for a real text file: many sites answer unknown paths with an HTML page. */
async function isTextFile(fetcher: Fetcher, url: string): Promise<boolean> {
  try {
    const res = await fetcher.fetch(url, "text");
    return res.status === 200 && !isHtml(res.contentType);
  } catch {
    return false;
  }
}

/** Status for links among fetched pages, plus up to 20 more homepage links (never robots-disallowed ones). */
async function checkInternalLinks(fetcher: Fetcher, pages: PageFacts[], robots: Robots, deadline: number): Promise<void> {
  const status = new Map<string, number>();
  for (const p of pages) {
    status.set(key(p.url), p.status);
    status.set(key(p.finalUrl), p.status);
  }
  const extra = pages[0]!.internalLinks
    .map((l) => l.url)
    .filter((u) => isCrawlable(u) && robots.allows(u, CRAWLER_BOT) && !status.has(key(u)))
    .slice(0, 20);
  for (const url of extra) {
    if (Date.now() >= deadline) break;
    try {
      status.set(key(url), (await fetcher.fetch(url)).status);
    } catch (e) {
      if (!(e instanceof FetchError && e.code === "blocked")) status.set(key(url), 0);
    }
  }
  for (const p of pages) p.internalLinks = p.internalLinks.map((l) => ({ url: l.url, status: status.get(key(l.url)) ?? null }));
}
```

Replace `packages/crawler/src/index.ts` with:

```ts
// Safe fetching and HTML → facts (ADR-0010). Knows nothing about scores.
export { crawlSite, CrawlError, CRAWLER_BOT, userAgent, type CrawlOptions, type CrawlOutput, type CrawlProgress } from "./crawl";
export { BlockedAddressError, isAllowedAddress } from "./guard";
```

- [ ] **Step 5: Verify and commit**

```bash
pnpm --filter @svp/crawler test && (cd packages/crawler && npx tsc --noEmit)
git add packages/crawler && git commit -m "feat(crawler): crawl a site politely into site and page facts"
```

Note for the "rushed" case: with `budgetMs: 0` the loop never starts, so only the homepage is fetched and `partial` is true.

---

### Task 12: Fixture-site score check and the scan CLI

**Files:** Create `packages/crawler/test/score-fixture.test.ts`, `packages/crawler/src/cli.ts`

- [ ] **Step 1: Test** `packages/crawler/test/score-fixture.test.ts`

```ts
import { RULES_V1, score } from "@svp/core";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crawlSite } from "../src/crawl";
import { startFixtureSite } from "./fixture-site";
import { loopback } from "./server";

const SITE_DIR = fileURLToPath(new URL("./fixtures/site", import.meta.url));
let site: Awaited<ReturnType<typeof startFixtureSite>>;
beforeAll(async () => {
  site = await startFixtureSite(SITE_DIR, 0, "127.0.0.1");
});
afterAll(() => site.close());

describe("rules v1 on the fixture site", () => {
  it("finds the problems planted in the fixture, and only real ones", async () => {
    const { site: facts, pages } = await crawlSite(`${site.origin}/`, { ...loopback(site.port), pageCap: 10, budgetMs: 20_000, botInfoUrl: "https://app.test/bot", delayMs: 0 });
    const result = score(facts, pages, RULES_V1);
    const ids = result.issues.map((i) => i.checkId);

    expect(result.pagesScanned).toBe(6);
    expect(result.pages.filter((p) => p.blockedBy).map((p) => [new URL(p.url).pathname, p.blockedBy])).toEqual([
      ["/missing", "seo.status_ok"],
      ["/contact", "seo.indexable"],
    ]);
    expect(ids).toEqual(expect.arrayContaining([
      "seo.status_ok", "seo.indexable", "seo.meta_description", "seo.h1_single", "seo.heading_order", "seo.image_alt",
      "seo.internal_links_ok", "seo.lang", "seo.viewport", "aeo.schema_page_type", "aeo.content_in_html", "seo.https",
    ]));
    // Planted strengths must not be reported as problems.
    expect(ids).not.toContain("geo.ai_search_bots");
    expect(ids).not.toContain("geo.organization_schema");
    expect(ids).not.toContain("geo.author");
    expect(ids).not.toContain("geo.citable_facts");
    expect(result.info.find((i) => i.checkId === "geo.training_bots")?.finding).toContain("GPTBot, CCBot");
    for (const s of Object.values(result.scores)) expect(s).toBeGreaterThanOrEqual(0);
    for (const s of Object.values(result.scores)) expect(s).toBeLessThanOrEqual(100);

    expect({ scores: result.scores, issues: result.issues.map((i) => [i.checkId, i.pointsToGain, i.pageCount]) }).toMatchSnapshot();
  });
});
```

Run `pnpm --filter @svp/crawler test`. Expected: PASS, and a new snapshot file `packages/crawler/test/__snapshots__/score-fixture.test.ts.snap`. **Read the snapshot** and check it makes sense: every issue listed is one of the planted problems; points to gain are positive; the highest-ranked issues are the blocked pages and thin homepage text. If something is wrong, fix the rule or the crawler, delete the snapshot, and re-run.

- [ ] **Step 2: CLI for calibration** `packages/crawler/src/cli.ts`

```ts
/** Calibration helper: `pnpm --filter @svp/crawler scan example.com [pages]`. Real DNS, default guard, no database. */
import { RULES_V1, score } from "@svp/core";
import { CrawlError, crawlSite } from "./crawl";

const [, , input, pagesArg] = process.argv;
if (!input) {
  console.error("Usage: pnpm --filter @svp/crawler scan <url> [pages]");
  process.exit(1);
}
const start = /^https?:\/\//i.test(input) ? input : `https://${input}`;
try {
  const { site, pages } = await crawlSite(start, {
    pageCap: Number(pagesArg ?? 10),
    budgetMs: 25_000,
    botInfoUrl: `${process.env.APP_URL ?? "https://example.invalid"}/bot`,
  });
  const r = score(site, pages, RULES_V1);
  console.log(
    JSON.stringify(
      {
        origin: site.origin,
        scores: r.scores,
        pagesScanned: r.pagesScanned,
        pagesFound: r.pagesFound,
        partial: r.partial,
        issues: r.issues.map((i) => ({ check: i.checkId, points: i.pointsToGain, pages: i.pageCount, example: i.example })),
        info: r.info.map((i) => i.finding),
      },
      null,
      2,
    ),
  );
} catch (e) {
  if (e instanceof CrawlError) {
    console.error(`Scan failed: ${e.code}`);
    process.exit(2);
  }
  throw e;
}
```

Try it on a well-known public site (polite: 10 pages):

```bash
pnpm --filter @svp/crawler scan wordpress.org
```

Expected: JSON with three scores and a list of issues; no crash.

- [ ] **Step 3: Verify and commit**

```bash
pnpm --filter @svp/crawler test && (cd packages/crawler && npx tsc --noEmit)
git add packages/crawler && git commit -m "test(crawler): rules v1 on the fixture site; scan CLI for calibration"
```

---
### Task 13: Database — `public_scans` table and services

**Files:** Create `packages/db/src/public-scans/{schema,service,service.test}.ts`, `packages/db/src/scripts/e2e-clear-scans.ts`; modify `packages/db/src/schema.ts`, `packages/db/src/index.ts`, `packages/db/package.json`; generated `packages/db/migrations/0007_public_scans.sql`

Not tenant data (no `workspace_id`): anonymous scans belong to no workspace. RLS on with **no policies**: unreadable through the Supabase REST API; every read goes through these services by id.

- [ ] **Step 1: Failing tests** `packages/db/src/public-scans/service.test.ts`

```ts
import { RULES_V1, score } from "@svp/core";
import { makePage, makeSite } from "@svp/core/testing";
import { inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { close, db } from "../../test/helpers";
import { publicScans } from "./schema";
import {
  createPublicScan,
  failPublicScan,
  failStuckPublicScans,
  findRecentPublicScan,
  finishPublicScan,
  getPublicScan,
  markPublicScanRunning,
  purgeExpiredPublicScans,
  updatePublicScanProgress,
} from "./service";

const ids: string[] = [];
afterAll(async () => {
  if (ids.length) await db.delete(publicScans).where(inArray(publicScans.id, ids));
  await close();
});
const create = async (origin = "https://example.com") => {
  const { id } = await createPublicScan(db, { origin, ipHash: "hash", userId: null, scoringVersion: "v1" });
  ids.push(id);
  return id;
};
const result = () => score(makeSite(), [makePage()], RULES_V1);
const MIN = 60_000;

describe("public scan lifecycle", () => {
  it("goes queued → running → done, with progress and the result", async () => {
    const id = await create();
    expect((await getPublicScan(db, id))?.status).toBe("queued");
    await markPublicScanRunning(db, id);
    await updatePublicScanProgress(db, id, { found: 5, done: 2 });
    expect(await getPublicScan(db, id)).toMatchObject({ status: "running", pagesTotal: 5, pagesDone: 2 });
    const r = result();
    await finishPublicScan(db, id, r);
    const done = await getPublicScan(db, id);
    expect(done).toMatchObject({ status: "done", pagesDone: 1, error: null });
    expect(done?.result?.scores).toEqual(r.scores);
    expect(done?.finishedAt).toBeInstanceOf(Date);
  });

  it("records a failure code, and a finished scan never changes again", async () => {
    const id = await create();
    await markPublicScanRunning(db, id);
    await failPublicScan(db, id, "timeout");
    await finishPublicScan(db, id, result());
    expect(await getPublicScan(db, id)).toMatchObject({ status: "failed", error: "timeout", result: null });
  });

  it("returns null for unknown ids", async () => {
    expect(await getPublicScan(db, "00000000-0000-4000-8000-000000000000")).toBeNull();
  });
});

describe("findRecentPublicScan()", () => {
  it("reuses a finished scan of the same origin and scoring version from the last hour", async () => {
    const origin = `https://reuse-${Date.now()}.example`;
    const id = await create(origin);
    expect(await findRecentPublicScan(db, origin, "v1")).toBeNull();
    await markPublicScanRunning(db, id);
    await finishPublicScan(db, id, result());
    expect(await findRecentPublicScan(db, origin, "v1")).toEqual({ id });
    expect(await findRecentPublicScan(db, origin, "v2")).toBeNull();
    expect(await findRecentPublicScan(db, origin, "v1", new Date(Date.now() + 61 * MIN))).toBeNull();
  });
});

describe("maintenance", () => {
  it("purges results older than 30 days and fails scans stuck for 3 minutes", async () => {
    const origin = `https://old-${Date.now()}.example`;
    const [old] = await db.insert(publicScans).values({ origin, scoringVersion: "v1", createdAt: new Date(Date.now() - 31 * 86_400_000) }).returning();
    const [stuck] = await db.insert(publicScans).values({ origin, scoringVersion: "v1", status: "running", createdAt: new Date(Date.now() - 5 * MIN) }).returning();
    ids.push(old!.id, stuck!.id);
    const fresh = await create(origin);

    expect(await purgeExpiredPublicScans(db)).toBeGreaterThanOrEqual(1);
    expect(await getPublicScan(db, old!.id)).toBeNull();
    expect(await failStuckPublicScans(db)).toBeGreaterThanOrEqual(1);
    expect(await getPublicScan(db, stuck!.id)).toMatchObject({ status: "failed", error: "internal" });
    expect((await getPublicScan(db, fresh))?.status).toBe("queued");
  });
});
```

Run `pnpm --filter @svp/db test -- src/public-scans` → FAIL.

- [ ] **Step 2: Schema** `packages/db/src/public-scans/schema.ts`

```ts
import type { ScanResult } from "@svp/core";
import { index, integer, jsonb, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { authUsers } from "drizzle-orm/supabase";
import { createdAt } from "../columns";

export const publicScanStatus = pgEnum("public_scan_status", ["queued", "running", "done", "failed"]);

/** Anonymous light scans (spec 2A §7). Not tenant data. RLS on with no policies: server-only, read by id. Kept 30 days. */
export const publicScans = pgTable(
  "public_scans",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    origin: text("origin").notNull(),
    ipHash: text("ip_hash"),
    userId: uuid("user_id").references(() => authUsers.id, { onDelete: "set null" }),
    status: publicScanStatus("status").notNull().default("queued"),
    pagesTotal: integer("pages_total").notNull().default(0),
    pagesDone: integer("pages_done").notNull().default(0),
    scoringVersion: text("scoring_version").notNull(),
    result: jsonb("result").$type<ScanResult>(),
    error: text("error"),
    createdAt: createdAt(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [
    index("public_scans_origin_created_idx").on(t.origin, t.createdAt.desc()),
    index("public_scans_created_idx").on(t.createdAt),
    index("public_scans_user_idx").on(t.userId),
    index("public_scans_status_created_idx").on(t.status, t.createdAt),
  ],
).enableRLS();
```

Append to `packages/db/src/schema.ts`:

```ts
export * from "./public-scans/schema";
```

- [ ] **Step 3: Services** `packages/db/src/public-scans/service.ts`

```ts
import {
  PUBLIC_SCAN_RETENTION_DAYS,
  PUBLIC_SCAN_REUSE_MINUTES,
  PUBLIC_SCAN_STUCK_MINUTES,
  type PublicScanError,
  type ScanResult,
} from "@svp/core";
import { and, desc, eq, gt, inArray, lt } from "drizzle-orm";
import type { DbOrTx } from "../client";
import { publicScans } from "./schema";

const MIN = 60_000;
const ACTIVE = ["queued", "running"] as const;
export type PublicScanRow = typeof publicScans.$inferSelect;

export async function createPublicScan(
  db: DbOrTx,
  input: { origin: string; ipHash: string | null; userId: string | null; scoringVersion: string },
): Promise<{ id: string }> {
  const [row] = await db.insert(publicScans).values(input).returning({ id: publicScans.id });
  if (!row) throw new Error("public scan insert returned no row");
  return row;
}

/** Trusted read by id: the random id is the capability. Callers validate it's a UUID. */
export async function getPublicScan(db: DbOrTx, id: string): Promise<PublicScanRow | null> {
  const [row] = await db.select().from(publicScans).where(eq(publicScans.id, id)).limit(1);
  return row ?? null;
}

/** A finished scan of this origin with this scoring version from the last hour, to reuse instead of crawling again. */
export async function findRecentPublicScan(db: DbOrTx, origin: string, scoringVersion: string, now: Date = new Date()): Promise<{ id: string } | null> {
  const [row] = await db
    .select({ id: publicScans.id })
    .from(publicScans)
    .where(
      and(
        eq(publicScans.origin, origin),
        eq(publicScans.scoringVersion, scoringVersion),
        eq(publicScans.status, "done"),
        gt(publicScans.createdAt, new Date(now.getTime() - PUBLIC_SCAN_REUSE_MINUTES * MIN)),
      ),
    )
    .orderBy(desc(publicScans.createdAt))
    .limit(1);
  return row ?? null;
}

export async function markPublicScanRunning(db: DbOrTx, id: string, now: Date = new Date()): Promise<void> {
  await db.update(publicScans).set({ status: "running", startedAt: now }).where(and(eq(publicScans.id, id), inArray(publicScans.status, [...ACTIVE])));
}

export async function updatePublicScanProgress(db: DbOrTx, id: string, p: { found: number; done: number }): Promise<void> {
  await db.update(publicScans).set({ pagesTotal: p.found, pagesDone: p.done }).where(and(eq(publicScans.id, id), eq(publicScans.status, "running")));
}

export async function finishPublicScan(db: DbOrTx, id: string, result: ScanResult, now: Date = new Date()): Promise<void> {
  await db
    .update(publicScans)
    .set({ status: "done", result, pagesDone: result.pagesScanned, error: null, finishedAt: now })
    .where(and(eq(publicScans.id, id), eq(publicScans.status, "running")));
}

export async function failPublicScan(db: DbOrTx, id: string, error: PublicScanError, now: Date = new Date()): Promise<void> {
  await db.update(publicScans).set({ status: "failed", error, finishedAt: now }).where(and(eq(publicScans.id, id), inArray(publicScans.status, [...ACTIVE])));
}

/** Retention (spec 2A §7): results are deleted after 30 days. */
export async function purgeExpiredPublicScans(db: DbOrTx, now: Date = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - PUBLIC_SCAN_RETENTION_DAYS * 86_400_000);
  return (await db.delete(publicScans).where(lt(publicScans.createdAt, cutoff)).returning({ id: publicScans.id })).length;
}

/** A scan still queued or running 3 minutes after it was created has lost its worker. */
export async function failStuckPublicScans(db: DbOrTx, now: Date = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - PUBLIC_SCAN_STUCK_MINUTES * MIN);
  const rows = await db
    .update(publicScans)
    .set({ status: "failed", error: "internal", finishedAt: now })
    .where(and(inArray(publicScans.status, [...ACTIVE]), lt(publicScans.createdAt, cutoff)))
    .returning({ id: publicScans.id });
  return rows.length;
}
```

Append to `packages/db/src/index.ts`:

```ts
export * from "./public-scans/service";
```

- [ ] **Step 4: e2e reset script** `packages/db/src/scripts/e2e-clear-scans.ts`

```ts
import { like } from "drizzle-orm";
import { createDb } from "../client";
import { publicScans } from "../public-scans/schema";
import { rateLimits } from "../rate-limit/schema";

/** Local/CI only: forget public scans of the local fixture site and their rate-limit counters, so e2e runs start clean. */
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required");
if (process.env.APP_STAGE && process.env.APP_STAGE !== "local") throw new Error("e2e-clear-scans is local/CI only");
const { db, close } = createDb(url);
await db.delete(publicScans).where(like(publicScans.origin, "http://localhost:%"));
await db.delete(rateLimits).where(like(rateLimits.key, "public-scan:%"));
await close();
```

In `packages/db/package.json` `"scripts"`, add after `"e2e-seed"`:

```json
    "e2e-clear-scans": "tsx src/scripts/e2e-clear-scans.ts",
```

- [ ] **Step 5: Migration**

```bash
pnpm --filter @svp/db exec drizzle-kit generate --name public_scans
cat packages/db/migrations/0007_public_scans.sql
```

Expected: `CREATE TYPE "public"."public_scan_status"`, `CREATE TABLE "public_scans"`, `ALTER TABLE "public_scans" ENABLE ROW LEVEL SECURITY`, the `user_id` foreign key with `ON DELETE set null`, and the four indexes. Nothing else.

- [ ] **Step 6: Migrate, verify, commit**

```bash
pnpm db:migrate && pnpm --filter @svp/db test && (cd packages/db && npx tsc --noEmit)
git add packages/db && git commit -m "feat(db): public_scans table with lifecycle, reuse, retention, and stuck-scan services"
```

Expected: all db tests PASS, including `indexes.test.ts` (the `user_id` set-null foreign key has its index).

---

### Task 14: Worker — public scan and maintenance jobs

**Files:** Create `apps/worker/src/jobs/public-scan.ts`, `apps/worker/src/jobs/public-scan-maintenance.ts`, `apps/worker/test/public-scan.test.ts`; modify `apps/worker/src/index.ts`

- [ ] **Step 1: Failing tests** `apps/worker/test/public-scan.test.ts`

```ts
import { RULES_V1 } from "@svp/core";
import { makePage, makeSite } from "@svp/core/testing";
import { CrawlError } from "@svp/crawler";
import { createDb, createPublicScan, getPublicScan, schema } from "@svp/db";
import { inArray } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { runPublicScanMaintenance } from "../src/jobs/public-scan-maintenance";
import { runPublicScan } from "../src/jobs/public-scan";

const { db, close } = createDb(process.env.DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:55322/postgres");
const ids: string[] = [];
afterAll(async () => {
  if (ids.length) await db.delete(schema.publicScans).where(inArray(schema.publicScans.id, ids));
  await close();
});
const newScan = async () => {
  const { id } = await createPublicScan(db, { origin: "https://example.com", ipHash: null, userId: null, scoringVersion: RULES_V1.version });
  ids.push(id);
  return id;
};

describe("runPublicScan()", () => {
  it("crawls with progress, scores with rules v1, and stores the result", async () => {
    const id = await newScan();
    await runPublicScan(id, {
      db,
      crawl: async (origin, onProgress) => {
        expect(origin).toBe("https://example.com");
        await onProgress({ found: 2, done: 1 });
        return { site: makeSite(), pages: [makePage()] };
      },
    });
    const scan = await getPublicScan(db, id);
    expect(scan).toMatchObject({ status: "done", pagesTotal: 2, pagesDone: 1, error: null });
    expect(scan?.result?.scoringVersion).toBe("v1");
  });

  it("turns site problems into a failed scan with their code", async () => {
    const id = await newScan();
    await runPublicScan(id, { db, crawl: async () => Promise.reject(new CrawlError("robots_disallowed")) });
    expect(await getPublicScan(db, id)).toMatchObject({ status: "failed", error: "robots_disallowed" });
  });

  it("rethrows unexpected errors so the queue retries", async () => {
    const id = await newScan();
    await expect(runPublicScan(id, { db, crawl: async () => Promise.reject(new Error("boom")) })).rejects.toThrow("boom");
    expect((await getPublicScan(db, id))?.status).toBe("running");
  });

  it("skips scans that already finished", async () => {
    const id = await newScan();
    await runPublicScan(id, { db, crawl: async () => Promise.reject(new CrawlError("timeout")) });
    const crawl = vi.fn();
    await runPublicScan(id, { db, crawl });
    expect(crawl).not.toHaveBeenCalled();
  });
});

describe("runPublicScanMaintenance()", () => {
  it("reports what it purged and failed", async () => {
    expect(await runPublicScanMaintenance(db)).toEqual({ purged: expect.any(Number), failed: expect.any(Number) });
  });
});
```

Run `pnpm --filter @svp/worker test` → FAIL.

- [ ] **Step 2: Jobs**

`apps/worker/src/jobs/public-scan.ts`:

```ts
import { RULES_V1, score } from "@svp/core";
import { CrawlError, type CrawlOutput, type CrawlProgress } from "@svp/crawler";
import { failPublicScan, finishPublicScan, getPublicScan, markPublicScanRunning, updatePublicScanProgress, type DbOrTx } from "@svp/db";

export type PublicScanJob = { scanId: string };
export type PublicScanDeps = {
  db: DbOrTx;
  crawl: (origin: string, onProgress: (p: CrawlProgress) => Promise<void>) => Promise<CrawlOutput>;
};

/** Crawl → score → store. Site problems end the scan with a code; anything else is rethrown for a queue retry. */
export async function runPublicScan(scanId: string, deps: PublicScanDeps): Promise<void> {
  const scan = await getPublicScan(deps.db, scanId);
  if (!scan || scan.status === "done" || scan.status === "failed") return;
  await markPublicScanRunning(deps.db, scanId);
  let output: CrawlOutput;
  try {
    output = await deps.crawl(scan.origin, (p) => updatePublicScanProgress(deps.db, scanId, p));
  } catch (e) {
    if (e instanceof CrawlError) {
      await failPublicScan(deps.db, scanId, e.code);
      return;
    }
    throw e;
  }
  await finishPublicScan(deps.db, scanId, score(output.site, output.pages, RULES_V1));
}
```

`apps/worker/src/jobs/public-scan-maintenance.ts`:

```ts
import { failStuckPublicScans, purgeExpiredPublicScans, type DbOrTx } from "@svp/db";

/** Every 5 minutes: delete results older than 30 days; fail scans whose worker was lost. */
export async function runPublicScanMaintenance(db: DbOrTx, now: Date = new Date()): Promise<{ purged: number; failed: number }> {
  return { purged: await purgeExpiredPublicScans(db, now), failed: await failStuckPublicScans(db, now) };
}
```

- [ ] **Step 3: Wire into the worker.** Replace `apps/worker/src/index.ts` with:

```ts
import * as Sentry from "@sentry/node";
import {
  loopbackPortsFromEnv,
  PUBLIC_SCAN_BUDGET_MS,
  PUBLIC_SCAN_MAINTENANCE_QUEUE,
  PUBLIC_SCAN_PAGE_CAP,
  PUBLIC_SCAN_QUEUE,
  SENTRY_DATA_COLLECTION,
} from "@svp/core";
import { crawlSite } from "@svp/crawler";
import { createDb } from "@svp/db";
import { PgBoss } from "pg-boss";
import { requireEnv } from "./env";
import { HEARTBEAT_QUEUE, heartbeat } from "./jobs/heartbeat";
import { runPublicScan, type PublicScanJob } from "./jobs/public-scan";
import { runPublicScanMaintenance } from "./jobs/public-scan-maintenance";

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  enabled: Boolean(process.env.SENTRY_DSN),
  environment: process.env.APP_STAGE ?? "local",
  dataCollection: { ...SENTRY_DATA_COLLECTION, httpBodies: [...SENTRY_DATA_COLLECTION.httpBodies] },
});

const databaseUrl = requireEnv("DATABASE_URL");
const appUrl = process.env.APP_URL ?? "http://localhost:3000";
// Local development and CI only: lets the crawler reach the e2e fixture site on localhost.
const allowLoopbackPorts = loopbackPortsFromEnv(process.env.APP_STAGE, process.env.SCAN_ALLOW_LOOPBACK_PORTS);
const { db, close: closeDb } = createDb(databaseUrl);

const boss = new PgBoss(databaseUrl);
boss.on("error", (error) => {
  Sentry.captureException(error);
  console.error("pg-boss error", error);
});

/** Logs to Sentry and rethrows, so pg-boss records the failure and retries. */
const reported = <T>(name: string, fn: () => Promise<T>) =>
  fn().catch((error: unknown) => {
    Sentry.captureException(error, { tags: { job: name } });
    throw error;
  });

await boss.start();
for (const queue of [HEARTBEAT_QUEUE, PUBLIC_SCAN_QUEUE, PUBLIC_SCAN_MAINTENANCE_QUEUE]) {
  if (!(await boss.getQueue(queue))) await boss.createQueue(queue);
}
await boss.schedule(HEARTBEAT_QUEUE, "*/5 * * * *", {});
await boss.schedule(PUBLIC_SCAN_MAINTENANCE_QUEUE, "*/5 * * * *", {});

await boss.work(HEARTBEAT_QUEUE, async ([job]) => {
  await reported(HEARTBEAT_QUEUE, async () => console.log(JSON.stringify({ job: HEARTBEAT_QUEUE, id: job?.id, ...heartbeat() })));
});

await boss.work<PublicScanJob>(PUBLIC_SCAN_QUEUE, { localConcurrency: 4, pollingIntervalSeconds: 1 }, async ([job]) => {
  if (!job) return;
  await reported(PUBLIC_SCAN_QUEUE, () =>
    runPublicScan(job.data.scanId, {
      db,
      crawl: (origin, onProgress) =>
        crawlSite(origin, { pageCap: PUBLIC_SCAN_PAGE_CAP, budgetMs: PUBLIC_SCAN_BUDGET_MS, botInfoUrl: `${appUrl}/bot`, allowLoopbackPorts, onProgress }),
    }),
  );
});

await boss.work(PUBLIC_SCAN_MAINTENANCE_QUEUE, async () => {
  await reported(PUBLIC_SCAN_MAINTENANCE_QUEUE, async () => {
    console.log(JSON.stringify({ job: PUBLIC_SCAN_MAINTENANCE_QUEUE, ...(await runPublicScanMaintenance(db)) }));
  });
});
console.log("Worker started");

const shutdown = async () => {
  await boss.stop();
  await closeDb();
  await Sentry.close(2000);
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
```

If `tsc` rejects the `work` options or handler typing, read `node_modules/pg-boss/dist/index.d.ts` (`work<ReqData>(name, options, handler)`) and adjust the generic, keeping `localConcurrency: 4` and `pollingIntervalSeconds: 1`.

- [ ] **Step 4: Verify and commit**

```bash
pnpm --filter @svp/worker test && pnpm --filter @svp/worker typecheck
git add apps/worker && git commit -m "feat(worker): public scan and maintenance jobs"
```

Optional smoke test (two terminals): `pnpm --filter @svp/worker dev` should log `Worker started` and, within 5 minutes, a `public-scan-maintenance` line.

---

### Task 15: Web — environment, Turnstile check, job queue, CSP, headers

**Files:** Modify `apps/web/src/server/env.ts`, `apps/web/src/server/request.ts`, `apps/web/src/lib/csp.ts`, `apps/web/next.config.ts`, `apps/web/test/{env,csp,health}.test.ts`, `.env.example`, `.github/workflows/ci.yml`, `turbo.json`; create `apps/web/src/server/{turnstile,queue}.ts`, `apps/web/test/turnstile.test.ts`

Cloudflare's published **test keys** (always pass) are used locally and in CI: site key `1x00000000000000000000AA`, secret key `1x0000000000000000000000000000000AA`.

- [ ] **Step 1: Failing tests**

In `apps/web/test/env.test.ts`, add to the `valid` object:

```ts
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: "1x00000000000000000000AA",
  TURNSTILE_SECRET_KEY: "1x0000000000000000000000000000000AA",
```

and add inside the `describe`:

```ts
  it("requires the Turnstile keys and accepts the local scan settings", () => {
    expect(() => parseServerEnv({ ...valid, TURNSTILE_SECRET_KEY: undefined })).toThrow(/TURNSTILE_SECRET_KEY/);
    expect(() => parseServerEnv({ ...valid, NEXT_PUBLIC_TURNSTILE_SITE_KEY: undefined })).toThrow(/NEXT_PUBLIC_TURNSTILE_SITE_KEY/);
    expect(parseServerEnv({ ...valid, APP_STAGE: "local", SCAN_ALLOW_LOOPBACK_PORTS: "4555" })).toMatchObject({ APP_STAGE: "local", SCAN_ALLOW_LOOPBACK_PORTS: "4555" });
    expect(() => parseServerEnv({ ...valid, APP_STAGE: "prod" })).toThrow(/APP_STAGE/);
  });
```

In `apps/web/test/csp.test.ts`, add inside the `describe("buildCsp()")`:

```ts
  it("allows only Cloudflare Turnstile to be framed", () => {
    expect(directives(buildCsp(base))["frame-src"]).toEqual(["https://challenges.cloudflare.com"]);
  });
```

Create `apps/web/test/turnstile.test.ts`:

```ts
import { describe, expect, it, vi } from "vitest";
import { verifyTurnstile } from "@/server/turnstile";

const respond = (body: unknown) => vi.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify(body)));

describe("verifyTurnstile()", () => {
  it("accepts a token Cloudflare confirms, sending secret, token, and IP", async () => {
    const fetchImpl = respond({ success: true });
    expect(await verifyTurnstile("token", "203.0.113.9", { secret: "secret", fetchImpl })).toBe(true);
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe("https://challenges.cloudflare.com/turnstile/v0/siteverify");
    const body = init.body as URLSearchParams;
    expect([body.get("secret"), body.get("response"), body.get("remoteip")]).toEqual(["secret", "token", "203.0.113.9"]);
  });

  it("rejects empty tokens, refusals, and network errors", async () => {
    expect(await verifyTurnstile("", null, { secret: "s", fetchImpl: respond({ success: true }) })).toBe(false);
    expect(await verifyTurnstile("t", null, { secret: "s", fetchImpl: respond({ success: false }) })).toBe(false);
    const broken = vi.fn(async () => Promise.reject(new Error("offline")));
    expect(await verifyTurnstile("t", null, { secret: "s", fetchImpl: broken })).toBe(false);
  });
});
```

In `apps/web/test/health.test.ts`, after the `SUPABASE_SECRET_KEY` line add:

```ts
process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ??= "1x00000000000000000000AA";
process.env.TURNSTILE_SECRET_KEY ??= "1x0000000000000000000000000000000AA";
```

Run `pnpm --filter @svp/web test` → FAIL.

- [ ] **Step 2: Environment.** In `apps/web/src/server/env.ts`, add to the schema object (after `SUPABASE_SECRET_KEY`):

```ts
  // Cloudflare Turnstile on the public scan form. The site key is public; the secret is server-only.
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: z.string().min(1),
  TURNSTILE_SECRET_KEY: z.string().min(1),
  APP_STAGE: z.enum(["local", "staging", "production"]).optional(),
  // Local development and CI only (e2e fixture site); ignored unless APP_STAGE=local.
  SCAN_ALLOW_LOOPBACK_PORTS: z.string().optional(),
```

and add at the end of the file:

```ts
export const turnstileSiteKey = () => serverEnv().NEXT_PUBLIC_TURNSTILE_SITE_KEY;
export const turnstileSecretKey = () => serverEnv().TURNSTILE_SECRET_KEY;
export const scanLoopbackPorts = () => loopbackPortsFromEnv(serverEnv().APP_STAGE, serverEnv().SCAN_ALLOW_LOOPBACK_PORTS);
```

with `import { loopbackPortsFromEnv } from "@svp/core";` added to the imports.

- [ ] **Step 3: Client IP.** In `apps/web/src/server/request.ts`, replace `clientIpHash` with:

```ts
/** The client's IP, for Turnstile verification only. Never stored. */
export async function clientIp(): Promise<string | null> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || null;
}

/** Hash of the client IP for rate-limit keys (never store raw IPs). */
export async function clientIpHash(): Promise<string> {
  return createHash("sha256")
    .update((await clientIp()) ?? "unknown")
    .digest("hex")
    .slice(0, 32);
}
```

- [ ] **Step 4: Turnstile** `apps/web/src/server/turnstile.ts`

```ts
const SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/** Server-side check of a Turnstile token (single use). Any error counts as a failed check. */
export async function verifyTurnstile(
  token: string,
  remoteIp: string | null,
  { secret, fetchImpl = fetch }: { secret: string; fetchImpl?: (url: string, init: RequestInit) => Promise<Response> },
): Promise<boolean> {
  if (!token || token.length > 2048) return false;
  const body = new URLSearchParams({ secret, response: token });
  if (remoteIp) body.set("remoteip", remoteIp);
  try {
    const res = await fetchImpl(SITEVERIFY, { method: "POST", body, signal: AbortSignal.timeout(5_000) });
    const data = (await res.json()) as { success?: unknown };
    return data.success === true;
  } catch {
    return false;
  }
}
```

- [ ] **Step 5: Job queue** `apps/web/src/server/queue.ts`

```ts
import { PUBLIC_SCAN_QUEUE } from "@svp/core";
import { PgBoss } from "pg-boss";
import { serverEnv } from "./env";

type Holder = { svpQueue?: Promise<PgBoss> };
const holder = globalThis as unknown as Holder;

/** Send-only pg-boss client: the worker owns schema, queues, schedules, and maintenance. */
function queue(): Promise<PgBoss> {
  holder.svpQueue ??= (async () => {
    const boss = new PgBoss({ connectionString: serverEnv().DATABASE_URL, max: 2, supervise: false, schedule: false, migrate: false });
    boss.on("error", (error) => console.error("pg-boss error", error));
    await boss.start();
    return boss;
  })();
  return holder.svpQueue;
}

export async function enqueuePublicScan(scanId: string): Promise<void> {
  await (await queue()).send(PUBLIC_SCAN_QUEUE, { scanId }, { retryLimit: 1, retryDelay: 5, expireInSeconds: 120 });
}
```

- [ ] **Step 6: CSP.** In `apps/web/src/lib/csp.ts`, add after the `"connect-src 'self'"` line:

```ts
    // Cloudflare Turnstile (public scan form) renders in an iframe; its script is loaded by our own trusted code ('strict-dynamic').
    "frame-src https://challenges.cloudflare.com",
```

- [ ] **Step 7: Next config.** In `apps/web/next.config.ts`, add `serverExternalPackages: ["pg-boss"],` after `transpilePackages`, and append a second entry to the array returned by `headers()` (after the existing `/:path*` entry, so it wins for these paths):

```ts
      {
        // Public scan results: private links. Never indexed, never leaked through the Referer header.
        source: "/scan/:id",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
```

- [ ] **Step 8: Environment files and CI**

Append to `.env.example`:

```bash

# Cloudflare Turnstile (public scan form). Local/CI use Cloudflare's test keys:
#   site 1x00000000000000000000AA, secret 1x0000000000000000000000000000000AA
NEXT_PUBLIC_TURNSTILE_SITE_KEY=
TURNSTILE_SECRET_KEY=
# Worker: this app's public URL (crawler user agent links to <APP_URL>/bot)
APP_URL=http://localhost:3000
# Local development and CI only: localhost ports the scanner may reach (e2e fixture site). Never set in staging/production.
SCAN_ALLOW_LOOPBACK_PORTS=
```

Add local values (both env files; the worker reads the root one, the web app reads its own):

```bash
printf 'NEXT_PUBLIC_TURNSTILE_SITE_KEY=1x00000000000000000000AA\nTURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA\nSCAN_ALLOW_LOOPBACK_PORTS=4555\n' | tee -a .env.local >> apps/web/.env.local
printf 'APP_URL=http://localhost:3000\n' >> .env.local
grep -c TURNSTILE apps/web/.env.local   # expect 2
```

In `.github/workflows/ci.yml`, extend the job's `env:` block:

```yaml
    env:
      DATABASE_URL: postgresql://postgres:postgres@127.0.0.1:55322/postgres
      APP_STAGE: local
      NEXT_PUBLIC_TURNSTILE_SITE_KEY: 1x00000000000000000000AA
      TURNSTILE_SECRET_KEY: 1x0000000000000000000000000000000AA
      SCAN_ALLOW_LOOPBACK_PORTS: "4555"
```

In `turbo.json`, change the `e2e` task's `passThroughEnv` to:

```json
      "passThroughEnv": ["DATABASE_URL", "NEXT_PUBLIC_*", "CI", "APP_STAGE", "TURNSTILE_SECRET_KEY", "SCAN_ALLOW_LOOPBACK_PORTS", "APP_URL"]
```

and the `test` task's to `["DATABASE_URL"]` (unchanged).

- [ ] **Step 9: Verify and commit**

```bash
pnpm --filter @svp/web test && pnpm --filter @svp/web typecheck && pnpm --filter @svp/web lint
git add .env.example .github turbo.json apps/web && git commit -m "feat(web): Turnstile check, send-only job queue, scan env, CSP and headers"
```

---

### Task 16: Shape the scan screens (Impeccable)

> **STOP — owner model switch:** before starting this task, tell the owner: "Task 16 (screen shaping) is next. Please switch to Opus (`/model` → Opus) and reply 'continue'." Wait for the reply; do not start the task on another model.

- [ ] **Step 1:** Run `/impeccable shape` for the public scan surfaces, in the DESIGN.md world (Inspection Report, calm finish), Mode **Operate** for results and a restrained entry for the form (it is a tool, not a marketing page):
  - `/scan`: the form (website address, Turnstile, "Scan site"), what we check, link to `/bot`.
  - `/scan/[id]`: **progress** (queued, running with "Checked N of M pages"), **results signed out** (three readiness Score Bands with the "readiness, not ranking" note, top 5 issues, "+N more issues" sign-in prompt, info lines, partial-scan note), **results signed in** (all issues), **failed** (message + try again).
  - `/bot`: what SVPBot fetches, how often, how to block it.
- [ ] **Step 2:** Content is fixed by spec 2A §6 and this plan (Tasks 17–18). The brief decides layout, hierarchy, and states. These names are used by tests and must survive: label **"Website address"**, button **"Scan site"**, hidden input `name="turnstileToken"`, wrapper `data-turnstile-widget`, Score Band labels **"SEO readiness" / "AEO readiness" / "GEO readiness"**, issue rows `data-testid="issue"`, teaser text **"N more issues."** (or "1 more issue."), error message **"Enter a website address, like example.com."**.
- [ ] **Step 3:** Save the brief(s) (Impeccable stores them under `apps/web/.impeccable/surfaces/`), then `git add apps/web/.impeccable && git commit -m "docs(design): shape the public scan screens"`.
- [ ] **Step 4:** Tell the owner: "Shaping is done. Please switch back to Sonnet for Tasks 17–21 and reply 'continue'."

---
### Task 17: Web — start-scan action, messages, status endpoint

**Files:** Create `apps/web/src/app/scan/{actions,messages}.ts`, `apps/web/src/app/api/public-scans/[id]/route.ts`, `apps/web/test/scan-messages.test.ts`

- [ ] **Step 1: Failing test** `apps/web/test/scan-messages.test.ts`

```ts
import { PUBLIC_SCAN_ERRORS } from "@svp/core";
import { describe, expect, it } from "vitest";
import { FORM_MESSAGES, scanErrorMessage } from "@/app/scan/messages";

describe("scan messages", () => {
  it("explain every scan failure in plain language", () => {
    for (const code of PUBLIC_SCAN_ERRORS) {
      const message = scanErrorMessage(code);
      expect(message).not.toMatch(/_/);
      expect(message.length).toBeGreaterThan(15);
    }
  });
  it("fall back for unknown or missing codes", () => {
    expect(scanErrorMessage("weird")).toBe(scanErrorMessage("internal"));
    expect(scanErrorMessage(null)).toBe(scanErrorMessage("internal"));
  });
  it("form messages are plain language", () => {
    for (const m of Object.values(FORM_MESSAGES)) expect(m).not.toMatch(/_/);
  });
});
```

Run `pnpm --filter @svp/web test` → FAIL.

- [ ] **Step 2: Messages** `apps/web/src/app/scan/messages.ts`

```ts
import { isPublicScanError, type PublicScanError } from "@svp/core";

const SCAN_ERRORS: Record<PublicScanError, string> = {
  unreachable: "We couldn't reach this site. Check the address and try again.",
  blocked_address: "That address can't be scanned.",
  robots_disallowed: "This site asks crawlers not to visit, so we didn't scan it.",
  not_html: "That address doesn't return a web page.",
  timeout: "The site took too long to respond. Try again in a few minutes.",
  internal: "Something went wrong on our side. Try again in a minute.",
};

export const scanErrorMessage = (code: string | null) => SCAN_ERRORS[code && isPublicScanError(code) ? code : "internal"];

export const FORM_MESSAGES = {
  captcha: "Please complete the security check and try again.",
  invalid_url: "Enter a website address, like example.com.",
  rate_limited: "You've run several scans recently. Try again in an hour, or sign in for more.",
  unavailable: "Scanning is unavailable right now. Try again in a minute.",
} as const;
```

- [ ] **Step 3: Action** `apps/web/src/app/scan/actions.ts`

```ts
"use server";
import { normalizeScanOrigin, RULES_V1 } from "@svp/core";
import { consumeRateLimit, createPublicScan, failPublicScan, findRecentPublicScan } from "@svp/db";
import { redirect } from "next/navigation";
import { getDb } from "@/server/db";
import { scanLoopbackPorts, turnstileSecretKey } from "@/server/env";
import { enqueuePublicScan } from "@/server/queue";
import { clientIp, clientIpHash } from "@/server/request";
import { getSession } from "@/server/session";
import { verifyTurnstile } from "@/server/turnstile";
import { FORM_MESSAGES } from "./messages";

/** `url` echoes what was typed so the field keeps it after an error. */
export type ScanFormState = { message?: string; url?: string };

export async function startPublicScanAction(_prev: ScanFormState, formData: FormData): Promise<ScanFormState> {
  const session = await getSession();
  const typed = String(formData.get("url") ?? "").slice(0, 2048);

  // Signed-out visitors prove they're human; signed-in users are limited by account instead.
  if (!session) {
    const human = await verifyTurnstile(String(formData.get("turnstileToken") ?? ""), await clientIp(), { secret: turnstileSecretKey() });
    if (!human) return { message: FORM_MESSAGES.captcha, url: typed };
  }

  const origin = normalizeScanOrigin(typed, { allowLoopbackPorts: scanLoopbackPorts() });
  if (!origin) return { message: FORM_MESSAGES.invalid_url, url: typed };

  const db = getDb();
  // A recent finished scan of the same site is reused and doesn't count against the limit.
  const recent = await findRecentPublicScan(db, origin, RULES_V1.version);
  if (recent) redirect(`/scan/${recent.id}`);

  const ipHash = session ? null : await clientIpHash();
  const limit = await consumeRateLimit(
    db,
    session ? { key: `public-scan:user:${session.userId}`, limit: 20, windowSeconds: 3600 } : { key: `public-scan:ip:${ipHash}`, limit: 5, windowSeconds: 3600 },
  );
  if (!limit.allowed) return { message: FORM_MESSAGES.rate_limited, url: typed };

  const { id } = await createPublicScan(db, { origin, ipHash, userId: session?.userId ?? null, scoringVersion: RULES_V1.version });
  try {
    await enqueuePublicScan(id);
  } catch (error) {
    console.error("enqueue public scan failed", error);
    await failPublicScan(db, id, "internal");
    return { message: FORM_MESSAGES.unavailable, url: typed };
  }
  redirect(`/scan/${id}`);
}
```

- [ ] **Step 4: Status endpoint** `apps/web/src/app/api/public-scans/[id]/route.ts`

```ts
import { getPublicScan } from "@svp/db";
import { z } from "zod";
import { getDb } from "@/server/db";

export const dynamic = "force-dynamic";

/** Progress only (no results): polled by the result page while a scan runs. The random id is the capability. */
export async function GET(_request: Request, { params }: RouteContext<"/api/public-scans/[id]">): Promise<Response> {
  const { id } = await params;
  const scan = z.uuid().safeParse(id).success ? await getPublicScan(getDb(), id) : null;
  if (!scan) return Response.json({ error: "not_found" }, { status: 404, headers: { "cache-control": "no-store" } });
  return Response.json({ status: scan.status, pagesTotal: scan.pagesTotal, pagesDone: scan.pagesDone }, { headers: { "cache-control": "no-store" } });
}
```

- [ ] **Step 5: Verify and commit**

```bash
pnpm --filter @svp/web test && pnpm --filter @svp/web typecheck && pnpm --filter @svp/web lint
git add apps/web && git commit -m "feat(web): start a public scan (Turnstile, validation, reuse, rate limit) and progress endpoint"
```

---

### Task 18: Web — scan, result, and bot pages

**Files:** Create `apps/web/src/components/shell/public-shell.tsx`, `apps/web/src/app/scan/{page,scan-form,turnstile-widget}.tsx`, `apps/web/src/app/scan/[id]/{page,scan-progress,scan-results}.tsx`, `apps/web/src/app/bot/page.tsx`; modify `apps/web/src/app/page.tsx`

The code below is the baseline that satisfies the content and test names. **Apply the Task 16 brief** on top of it (layout, hierarchy, states) without changing the names listed in Task 16 Step 2. Follow DESIGN.md: cobalt only for actions/links/focus; status colors only in tags and Score Bands; no shadows; ruled sheets.

- [ ] **Step 1: Public shell** `apps/web/src/components/shell/public-shell.tsx`

```tsx
import Link from "next/link";
import type { ReactNode } from "react";
import { Wordmark } from "./app-shell";

/** Public pages outside the app shell: the scan form, results, and the bot page. */
export function PublicShell({ signedIn, children }: { signedIn: boolean; children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex items-center justify-between border-b border-rule bg-surface px-4 py-3 md:px-10">
        <Wordmark />
        <Link href={signedIn ? "/app" : "/sign-in"} className="text-sm font-medium text-accent underline hover:text-accent-hover">
          {signedIn ? "Open the app" : "Sign in"}
        </Link>
      </header>
      <main id="main" className="mx-auto flex w-full max-w-[880px] flex-1 flex-col gap-8 px-4 py-10 md:py-14">
        {children}
      </main>
    </div>
  );
}
```

- [ ] **Step 2: Turnstile widget** `apps/web/src/app/scan/turnstile-widget.tsx`

```tsx
"use client";
import { useEffect, useRef, useState } from "react";

type TurnstileApi = { render(el: HTMLElement, opts: Record<string, unknown>): string; reset(id: string): void; remove(id: string): void };
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

/** Loads Cloudflare's script once. Inserted by our own (nonce-trusted) code, so the CSP's 'strict-dynamic' allows it. */
function turnstileReady(): Promise<TurnstileApi> {
  if (!document.querySelector("script[data-turnstile]")) {
    const script = document.createElement("script");
    script.src = SRC;
    script.async = true;
    script.dataset.turnstile = "";
    document.head.appendChild(script);
  }
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const tick = () => {
      if (window.turnstile) return resolve(window.turnstile);
      if (Date.now() - started > 15_000) return reject(new Error("Turnstile didn't load"));
      setTimeout(tick, 100);
    };
    tick();
  });
}

/** Renders the check and puts its token in a hidden "turnstileToken" field. `resetKey` changes after each submit. */
export function TurnstileWidget({ siteKey, resetKey }: { siteKey: string; resetKey: unknown }) {
  const box = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);
  const [token, setToken] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    turnstileReady()
      .then((ts) => {
        if (cancelled || !box.current) return;
        widgetId.current = ts.render(box.current, {
          sitekey: siteKey,
          callback: (t: string) => setToken(t),
          "expired-callback": () => setToken(""),
          "error-callback": () => setToken(""),
        });
      })
      .catch(() => setFailed(true));
    return () => {
      cancelled = true;
      if (widgetId.current) window.turnstile?.remove(widgetId.current);
      widgetId.current = null;
    };
  }, [siteKey]);

  // Tokens are single use: get a fresh one after every submit.
  useEffect(() => {
    if (widgetId.current) window.turnstile?.reset(widgetId.current);
  }, [resetKey]);

  return (
    <div data-turnstile-widget className="flex flex-col gap-1.5">
      <div ref={box} />
      <input type="hidden" name="turnstileToken" value={token} />
      {failed && <p className="text-xs font-medium text-fail">The security check didn&apos;t load. Allow challenges.cloudflare.com and reload the page.</p>}
    </div>
  );
}
```

- [ ] **Step 3: Form** `apps/web/src/app/scan/scan-form.tsx`

```tsx
"use client";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/form-message";
import { startPublicScanAction, type ScanFormState } from "./actions";
import { TurnstileWidget } from "./turnstile-widget";

/** `siteKey` is null for signed-in users (no Turnstile; limited by account). */
export function ScanForm({ siteKey }: { siteKey: string | null }) {
  const [state, action, pending] = useActionState<ScanFormState, FormData>(startPublicScanAction, {});
  return (
    <form action={action} className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
        <div className="flex-1">
          <Field key={state.url} id="scan-url" name="url" label="Website address" placeholder="example.com" inputMode="url" autoComplete="url" defaultValue={state.url} required />
        </div>
        <Button type="submit" disabled={pending} className="sm:mt-[26px]">{pending ? "Starting…" : "Scan site"}</Button>
      </div>
      {siteKey && <TurnstileWidget siteKey={siteKey} resetKey={state} />}
      <FormMessage>{state.message}</FormMessage>
    </form>
  );
}
```

- [ ] **Step 4: Scan page** `apps/web/src/app/scan/page.tsx`

```tsx
import type { Metadata } from "next";
import Link from "next/link";
import { PublicShell } from "@/components/shell/public-shell";
import { Sheet } from "@/components/ui/sheet";
import { turnstileSiteKey } from "@/server/env";
import { getSession } from "@/server/session";
import { ScanForm } from "./scan-form";

export const metadata: Metadata = {
  title: "Free SEO, AEO, and GEO readiness check",
  description: "Scan up to 10 pages of any website and see how ready it is for Google, answer engines, and AI search, with the top issues explained.",
};

export default async function ScanPage() {
  const signedIn = Boolean(await getSession());
  return (
    <PublicShell signedIn={signedIn}>
      <div className="flex flex-col gap-3">
        <h1 className="text-3xl font-semibold tracking-[-0.02em] text-balance md:text-4xl">How ready is your site for search and AI answers?</h1>
        <p className="max-w-[60ch] text-muted">
          We check up to 10 pages in about 30 seconds and score SEO, AEO, and GEO readiness. Every point comes from a check you can read.
        </p>
      </div>
      <Sheet title="Scan a website" titleId="scan-heading">
        <ScanForm siteKey={signedIn ? null : turnstileSiteKey()} />
      </Sheet>
      <p className="text-xs text-muted">
        We read public pages only and follow each site&apos;s robots.txt.{" "}
        <Link href="/bot" className="text-accent underline hover:text-accent-hover">About our crawler</Link>
      </p>
    </PublicShell>
  );
}
```

- [ ] **Step 5: Progress** `apps/web/src/app/scan/[id]/scan-progress.tsx`

```tsx
"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { PageHeader, Sheet } from "@/components/ui/sheet";

type Progress = { status: "queued" | "running" | "done" | "failed"; pagesTotal: number; pagesDone: number };

/** Polls progress every 1.5 s; when the scan ends, re-renders the page on the server to show results or the failure. */
export function ScanProgress({ id, host, initial }: { id: string; host: string; initial: Progress }) {
  const router = useRouter();
  const [progress, setProgress] = useState(initial);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      try {
        const res = await fetch(`/api/public-scans/${id}`, { cache: "no-store" });
        if (res.ok) {
          const next = (await res.json()) as Progress;
          if (stopped) return;
          setProgress(next);
          if (next.status === "done" || next.status === "failed") {
            router.refresh();
            return;
          }
        }
      } catch {
        // Network blip: keep polling.
      }
      if (!stopped) timer = setTimeout(tick, 1_500);
    };
    timer = setTimeout(tick, 1_500);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [id, router]);

  const pct = progress.pagesTotal > 0 ? Math.round((progress.pagesDone / progress.pagesTotal) * 100) : 0;
  return (
    <>
      <PageHeader title={`Scanning ${host}`}>This takes about 30 seconds. You can keep this page open or come back to this link later.</PageHeader>
      <Sheet>
        <div className="flex flex-col gap-3">
          <p aria-live="polite" className="text-sm tabular-nums">
            {progress.status === "queued" ? "Waiting for a free crawler…" : `Checked ${progress.pagesDone} of ${progress.pagesTotal || "…"} pages`}
          </p>
          <div role="progressbar" aria-label="Scan progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="h-1.5 overflow-hidden rounded-sm bg-sunken">
            <div className="h-full bg-ink transition-[width] duration-300 ease-out motion-reduce:transition-none" style={{ width: `${pct}%` }} />
          </div>
        </div>
      </Sheet>
    </>
  );
}
```

- [ ] **Step 6: Results** `apps/web/src/app/scan/[id]/scan-results.tsx`

```tsx
import type { Issue, ScanResult } from "@svp/core";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { ScoreBand } from "@/components/ui/score-band";
import { PageHeader, Sheet } from "@/components/ui/sheet";
import { StatusTag } from "@/components/ui/status-tag";

const SEVERITY = {
  critical: { tone: "fail", word: "Critical" },
  warning: { tone: "warn", word: "Warning" },
  notice: { tone: "neutral", word: "Notice" },
} as const;
const FAMILY = { seo: "SEO", aeo: "AEO", geo: "GEO" } as const;

function IssueRow({ issue }: { issue: Issue }) {
  const severity = SEVERITY[issue.severity];
  return (
    <li data-testid="issue" className="flex flex-col gap-2 border-b border-rule px-5 py-4 last:border-0">
      <div className="flex flex-wrap items-center gap-2">
        <StatusTag tone={severity.tone}>{severity.word}</StatusTag>
        <span className="text-xs font-medium text-muted">{FAMILY[issue.family]}</span>
        {issue.tier === "emerging" && <StatusTag tone="neutral" mark="clock">Emerging</StatusTag>}
        <span className="ml-auto text-xs text-muted tabular-nums">up to +{issue.pointsToGain} {FAMILY[issue.family]} points</span>
      </div>
      <h3 className="text-sm font-semibold">{issue.title}</h3>
      <p className="text-sm text-muted">{issue.why}</p>
      <p className="text-sm"><span className="font-medium">How to fix:</span> {issue.fix}</p>
      <p className="text-xs text-muted">
        {issue.pageCount > 0 ? `${issue.pageCount} ${issue.pageCount === 1 ? "page" : "pages"}` : "Whole site"} · {issue.example}
      </p>
    </li>
  );
}

/** Signed out: top 5 issues only; the rest never reach the browser. Signed in: every issue. */
export function ScanResults({ scanId, host, result, signedIn }: { scanId: string; host: string; result: ScanResult; signedIn: boolean }) {
  const shown = signedIn ? result.issues : result.issues.slice(0, 5);
  const hidden = result.issues.length - shown.length;
  return (
    <>
      <PageHeader title={`Readiness report: ${host}`}>
        <span className="tabular-nums">Scanned {result.pagesScanned} of {result.pagesFound} pages found</span>
        {result.partial ? " (partial: the site was slow or the time limit was reached)" : ""} · Scoring {result.scoringVersion}
      </PageHeader>

      <Sheet title="Readiness scores" titleId="scores-heading">
        <div className="grid gap-5 sm:grid-cols-3">
          <ScoreBand label="SEO readiness" score={result.scores.seo} />
          <ScoreBand label="AEO readiness" score={result.scores.aeo} />
          <ScoreBand label="GEO readiness" score={result.scores.geo} />
        </div>
        <p className="mt-5 text-xs text-muted">Readiness measures what this site controls. It isn&apos;t a ranking or a prediction of AI citations.</p>
      </Sheet>

      <Sheet title={signedIn ? "Issues" : "Top issues"} titleId="issues-heading">
        {shown.length === 0 ? (
          <p className="text-sm text-muted">No issues found on the pages we checked.</p>
        ) : (
          <ol className="-m-5 flex flex-col">{shown.map((issue) => <IssueRow key={issue.checkId} issue={issue} />)}</ol>
        )}
      </Sheet>

      {hidden > 0 && (
        <div className="flex flex-col gap-3 rounded-md border border-rule bg-surface px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm">
            <span className="font-medium tabular-nums">{hidden} more {hidden === 1 ? "issue" : "issues"}.</span> Sign in free to see them all.
          </p>
          <Link href={`/sign-in?next=${encodeURIComponent(`/scan/${scanId}`)}`} className={buttonVariants({ size: "sm" })}>Sign in free</Link>
        </div>
      )}

      {result.info.length > 0 && (
        <Sheet title="Also worth knowing" titleId="info-heading">
          <dl className="-m-5 flex flex-col">
            {result.info.map((line) => (
              <div key={line.checkId} className="flex flex-col gap-1 border-b border-rule px-5 py-3 last:border-0 sm:flex-row sm:gap-4">
                <dt className="text-sm font-medium sm:w-48 sm:shrink-0">{line.title}</dt>
                <dd className="text-sm text-muted">{line.finding}</dd>
              </div>
            ))}
          </dl>
        </Sheet>
      )}
    </>
  );
}
```

- [ ] **Step 7: Result page** `apps/web/src/app/scan/[id]/page.tsx`

```tsx
import { isPublicScanExpired } from "@svp/core";
import { getPublicScan } from "@svp/db";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { PublicShell } from "@/components/shell/public-shell";
import { buttonVariants } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/sheet";
import { getDb } from "@/server/db";
import { getSession } from "@/server/session";
import { scanErrorMessage } from "../messages";
import { ScanProgress } from "./scan-progress";
import { ScanResults } from "./scan-results";

export const metadata: Metadata = { title: "Readiness report", robots: { index: false, follow: false } };

export default async function ScanResultPage({ params }: PageProps<"/scan/[id]">) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const scan = await getPublicScan(getDb(), id);
  if (!scan || isPublicScanExpired(scan.createdAt)) notFound();
  const signedIn = Boolean(await getSession());
  const host = new URL(scan.origin).host;

  return (
    <PublicShell signedIn={signedIn}>
      {scan.status === "queued" || scan.status === "running" ? (
        <ScanProgress id={scan.id} host={host} initial={{ status: scan.status, pagesTotal: scan.pagesTotal, pagesDone: scan.pagesDone }} />
      ) : scan.status === "failed" || !scan.result ? (
        <>
          <PageHeader title={`We couldn't scan ${host}`}>{scanErrorMessage(scan.error)}</PageHeader>
          <Link href="/scan" className={buttonVariants({ intent: "secondary", className: "w-fit" })}>Try another scan</Link>
        </>
      ) : (
        <ScanResults scanId={scan.id} host={host} result={scan.result} signedIn={signedIn} />
      )}
    </PublicShell>
  );
}
```

- [ ] **Step 8: Bot page** `apps/web/src/app/bot/page.tsx`

```tsx
import { CRAWLER_BOT } from "@svp/core";
import type { Metadata } from "next";
import { PublicShell } from "@/components/shell/public-shell";
import { PageHeader, Sheet } from "@/components/ui/sheet";
import { getSession } from "@/server/session";

export const metadata: Metadata = { title: "About our crawler", description: "What SVPBot fetches, how often, and how to block it." };

export default async function BotPage() {
  const signedIn = Boolean(await getSession());
  return (
    <PublicShell signedIn={signedIn}>
      <PageHeader title={`About ${CRAWLER_BOT}`}>Our crawler reads public web pages when someone asks us to check a site&apos;s search readiness.</PageHeader>
      <Sheet title="What it fetches" titleId="fetches-heading">
        <ul className="flex list-disc flex-col gap-2 pl-5 text-sm">
          <li>The homepage, robots.txt, the XML sitemap, and /llms.txt.</li>
          <li>Up to 10 pages for a free check, found through the homepage&apos;s links and the sitemap.</li>
          <li>At most 2 pages at a time, with a pause between batches. Only public pages; never forms or logins.</li>
          <li>It follows robots.txt rules for <code className="rounded-sm bg-sunken px-1 font-mono text-[13px]">{CRAWLER_BOT}</code> and for <code className="rounded-sm bg-sunken px-1 font-mono text-[13px]">*</code>.</li>
        </ul>
      </Sheet>
      <Sheet title="How to block it" titleId="block-heading">
        <p className="text-sm">Add this to your site&apos;s robots.txt:</p>
        <pre className="mt-3 rounded-md border border-rule bg-sunken px-4 py-3 font-mono text-[13px]">{`User-agent: ${CRAWLER_BOT}\nDisallow: /`}</pre>
      </Sheet>
    </PublicShell>
  );
}
```

The web app never imports `@svp/crawler`: `CRAWLER_BOT` comes from `@svp/core`.

- [ ] **Step 9: Home page.** In `apps/web/src/app/page.tsx`, change the GEO line to `{ name: "GEO", text: "AI search: crawler access, entity clarity, citable facts." }` (Google ignores llms.txt; spec 2A §5.4), and after the "Get started" link add:

```tsx
          <Link href="/scan" className="w-fit text-sm font-medium text-accent underline hover:text-accent-hover">Or check a site&apos;s readiness for free</Link>
```

- [ ] **Step 10: Verify and commit**

```bash
pnpm --filter @svp/web typecheck && pnpm --filter @svp/web lint && pnpm --filter @svp/web test
git add apps/web && git commit -m "feat(web): public scan form, live progress, readiness report, and bot page"
```

---

### Task 19: End-to-end — the public scan journey

**Files:** Create `packages/crawler/test/serve-fixture.ts`, `apps/web/e2e/global-setup.ts`, `apps/web/e2e/public-scan.spec.ts`; modify `packages/crawler/package.json`, `apps/web/e2e/helpers.ts`, `apps/web/playwright.config.ts`

The e2e run starts the real worker and the fixture site (port 4555) as separate processes, so the whole path runs: form → Turnstile (test keys) → action → queue → worker → crawler → scoring → database → polling → report.

- [ ] **Step 1: Fixture site process.** `packages/crawler/test/serve-fixture.ts`:

```ts
import { fileURLToPath } from "node:url";
import { startFixtureSite } from "./fixture-site";

const port = Number(process.argv[2] ?? 4555);
const site = await startFixtureSite(fileURLToPath(new URL("./fixtures/site", import.meta.url)), port);
console.log(`Fixture site on ${site.origin}`);
```

In `packages/crawler/package.json` `"scripts"`, add `"fixture-site": "tsx test/serve-fixture.ts",`.

- [ ] **Step 2: Global setup** `apps/web/e2e/global-setup.ts`

```ts
import { spawn, type ChildProcess } from "node:child_process";
import { resolve } from "node:path";

const ROOT = resolve(process.cwd(), "../..");
export const FIXTURE_PORT = 4555;

function start(args: string[], ready: RegExp, env: Record<string, string>): Promise<ChildProcess> {
  const child = spawn("pnpm", args, { cwd: ROOT, env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "inherit"], detached: true });
  return new Promise((resolvePromise, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out waiting for: pnpm ${args.join(" ")}`)), 60_000);
    child.stdout!.on("data", (chunk: Buffer) => {
      process.stdout.write(chunk);
      if (ready.test(chunk.toString())) {
        clearTimeout(timer);
        resolvePromise(child);
      }
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`pnpm ${args.join(" ")} exited (${code})`));
    });
  });
}

/** Starts the fixture site and a real worker for the public scan journey; stops both afterwards. */
export default async function globalSetup() {
  const env = {
    DATABASE_URL: process.env.DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:55322/postgres",
    APP_STAGE: "local",
    SCAN_ALLOW_LOOPBACK_PORTS: String(FIXTURE_PORT),
    APP_URL: "http://localhost:3100",
  };
  const site = await start(["--filter", "@svp/crawler", "fixture-site", String(FIXTURE_PORT)], /Fixture site on/, env);
  const worker = await start(["--filter", "@svp/worker", "start"], /Worker started/, env);
  return async () => {
    for (const child of [worker, site]) {
      child.removeAllListeners("exit");
      if (child.pid) process.kill(-child.pid, "SIGTERM");
    }
  };
}
```

- [ ] **Step 3: Playwright config.** In `apps/web/playwright.config.ts`, add `globalSetup: "./e2e/global-setup.ts",` after `testDir`, and add to `webServer`:

```ts
    env: {
      ...(process.env as Record<string, string>),
      APP_STAGE: "local",
      SCAN_ALLOW_LOOPBACK_PORTS: "4555",
      NEXT_PUBLIC_TURNSTILE_SITE_KEY: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "1x00000000000000000000AA",
      TURNSTILE_SECRET_KEY: process.env.TURNSTILE_SECRET_KEY ?? "1x0000000000000000000000000000000AA",
    },
```

- [ ] **Step 4: Helpers.** In `apps/web/e2e/helpers.ts`, replace `expectNoA11yViolations` with:

```ts
/** `exclude`: third-party widgets we can't change (e.g. the Turnstile iframe). */
export async function expectNoA11yViolations(page: Page, opts: { exclude?: string[] } = {}) {
  let builder = new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]);
  for (const selector of opts.exclude ?? []) builder = builder.exclude(selector);
  const results = await builder.analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
}
```

and append:

```ts
/** Forgets public scans of the local fixture site and their rate-limit counters. */
export function clearPublicScans() {
  execSync("pnpm --filter @svp/db --silent e2e-clear-scans", { cwd: ROOT, env: { ...process.env, DATABASE_URL: DB } });
}
```

- [ ] **Step 5: Journey** `apps/web/e2e/public-scan.spec.ts`

```ts
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { clearPublicScans, expectNoA11yViolations, signIn, uniqueEmail } from "./helpers";

const FIXTURE = "http://localhost:4555";

async function submitScan(page: Page, address: string) {
  await page.goto("/scan");
  await page.getByLabel("Website address").fill(address);
  await expect(page.locator('input[name="turnstileToken"]')).not.toHaveValue("", { timeout: 20_000 });
  await page.getByRole("button", { name: "Scan site" }).click();
}

test.beforeEach(() => clearPublicScans());

test("a visitor scans a site and sees readiness scores and the top issues", async ({ page }) => {
  await page.goto("/scan");
  await expectNoA11yViolations(page, { exclude: ["[data-turnstile-widget]"] });
  await submitScan(page, FIXTURE);
  await page.waitForURL(/\/scan\/[0-9a-f-]{36}$/);
  await expect(page.getByText("SEO readiness")).toBeVisible({ timeout: 45_000 });
  await expect(page.getByText("AEO readiness")).toBeVisible();
  await expect(page.getByText("GEO readiness")).toBeVisible();
  const issues = page.getByTestId("issue");
  await expect(issues.first()).toBeVisible();
  expect(await issues.count()).toBeLessThanOrEqual(5);
  await expect(page.getByText(/\d+ more issues?\./)).toBeVisible();
  await expectNoA11yViolations(page);

  const reportUrl = page.url();
  await signIn(page, uniqueEmail("scanner"));
  await page.goto(reportUrl);
  await expect(page.getByText(/\d+ more issues?\./)).toHaveCount(0);
  expect(await page.getByTestId("issue").count()).toBeGreaterThan(5);
});

test("a repeat scan of the same site within the hour reuses the report", async ({ page }) => {
  await submitScan(page, FIXTURE);
  await page.waitForURL(/\/scan\/[0-9a-f-]{36}$/);
  await expect(page.getByText("SEO readiness")).toBeVisible({ timeout: 45_000 });
  const first = page.url();
  await submitScan(page, FIXTURE);
  await page.waitForURL(first);
});

test("addresses that can't be scanned are refused in the form", async ({ page }) => {
  await submitScan(page, "http://127.0.0.1");
  await expect(page.getByText("Enter a website address, like example.com.")).toBeVisible();
  await expect(page.getByLabel("Website address")).toHaveValue("http://127.0.0.1");
});

test("unknown report links are not found", async ({ page }) => {
  const res = await page.goto("/scan/00000000-0000-4000-8000-000000000000");
  expect(res?.status()).toBe(404);
});
```

- [ ] **Step 6: Run**

```bash
pnpm --filter @svp/web e2e
```

Expected: all tests PASS (existing 8 + 4 new), axe clean, no CSP violations. If the CSP guard reports a Turnstile violation, add **only** the reported `challenges.cloudflare.com` source to the reported directive in `apps/web/src/lib/csp.ts` (with a matching `csp.test.ts` expectation), and re-run.

- [ ] **Step 7: Commit**

```bash
git add packages/crawler apps/web && git commit -m "test(web): public scan journey with a real worker and fixture site"
```

---

### Task 20: Docs

**Files:** `docs/ARCHITECTURE.md`, `docs/SECURITY.md`, `docs/SETUP.md`, `docs/superpowers/specs/2026-10-13-2a-scan-engine-public-scan-design.md`

- [ ] **Step 1: ARCHITECTURE.md Code map.** Add rows:

```markdown
| scoring (rules v1, engine) | `scoring/` (facts, engine, `rules-v1/`: the grading rules) | — | report: `scan/[id]/scan-results.tsx`; run by the worker |
| public-scans (anonymous light scans) | `public-scans/` (origin rules, limits, error codes) | `public-scans/` | `scan/`, `scan/[id]/`, `api/public-scans/[id]/`, `bot/`; worker `jobs/public-scan*.ts`; queue `src/server/queue.ts`; Turnstile `src/server/turnstile.ts` |
```

  Under "Cross-cutting", add: ``- `packages/crawler/`: safe fetching (`guard.ts`: SSRF guard; `fetch.ts`), robots/sitemap, HTML → facts (`extract.ts`), `crawl.ts`; `test/fixtures/site` is the shared fixture site (crawler tests, scoring snapshot, e2e); `pnpm --filter @svp/crawler scan <url>` for calibration.``

  In the Data model, replace the `public_scans` line with:
  `` - `public_scans` (id, origin, ip_hash, user_id, status: queued | running | done | failed, pages_total, pages_done, scoring_version, result jsonb, error, created_at, started_at, finished_at) — anonymous light scans; not tenant data; RLS on, no policies; kept 30 days ``

  Replace the `scoring_configs` line with: `` - Scoring rules: versioned code in `packages/core/src/scoring/rules-v1/` (owner decision 2026-10-13; no `scoring_configs` table). Every result stores its version. ``

- [ ] **Step 2: SECURITY.md**, under "Crawler (ADR-0010)", add:

  `- Implemented in `packages/crawler/src/guard.ts`: our own DNS lookup at connect time refuses any non-unicast answer (private, loopback, link-local incl. 169.254.169.254, CGNAT, multicast, ULA, IPv4-mapped); the socket connects to the checked address; IP literals are checked before any request; ports 80/443 only; redirects are followed manually and re-checked per hop (max 5); 10 s / 2 MB per response; 25 s per public scan. Loopback is allowed only when `APP_STAGE=local` and `SCAN_ALLOW_LOOPBACK_PORTS` is set (e2e fixture site); never set in staging or production.`
  `- Public scans: Turnstile verified server-side for signed-out users; 5/hour per IP hash, 20/hour per user; results readable only by their random id, `noindex` and `no-referrer`; signed-out pages receive only the top 5 issues.`

- [ ] **Step 3: SETUP.md** §6 (Turnstile): replace the item with: `- [ ] Cloudflare account → Turnstile → add a widget for the staging domain (and later production) → `NEXT_PUBLIC_TURNSTILE_SITE_KEY` + `TURNSTILE_SECRET_KEY` in Vercel. Local and CI use Cloudflare's test keys (already in `.env.example`).` In §11 (Railway), add: `- [ ] Worker variables: `DATABASE_URL`, `APP_STAGE`, `APP_URL` (the web app's public URL). Never set `SCAN_ALLOW_LOOPBACK_PORTS`.`

- [ ] **Step 4: Spec touch-ups** (implementation details settled in this plan): in §7 replace the `(status, started_at)` index with `(status, created_at)` (stuck scans are found by creation time); in §4.1 add "Issues also carry their check's evidence tier (shown as an "Emerging" tag)."; in §2 change "Rules v1 | `packages/core/src/scoring/rules-v1.ts`" to "`packages/core/src/scoring/rules-v1/` (one file per family)".

- [ ] **Step 5: Commit**

```bash
git add docs && git commit -m "docs: code map, data model, security, and setup for the scan engine and public scan"
```

---

### Task 21: Full check and draft PR

- [ ] **Step 1:** `pnpm typecheck && pnpm lint && pnpm test && pnpm --filter @svp/web e2e` → all PASS.
- [ ] **Step 2:** `pnpm --filter @svp/db exec drizzle-kit generate --name check` → expect "No schema changes". Delete any file it creates if it doesn't say that, and fix the schema instead.
- [ ] **Step 3:**

```bash
git push -u origin feat/2a-scan-engine
gh pr create --draft --base main --title "2A: scan engine and public scan" --body "Implements docs/superpowers/plans/2026-10-13-2a-scan-engine-public-scan.md (spec: docs/superpowers/specs/2026-10-13-2a-scan-engine-public-scan-design.md)."
```

Wait for CI to pass (`gh run watch`). The e2e job needs outbound internet (Cloudflare's Turnstile script and siteverify); GitHub runners have it.

---

### Task 22: Calibration (before testers)

> **STOP — owner model switch:** before starting this task, tell the owner: "Task 22 (calibration) is next. Please switch to Opus (`/model` → Opus) and reply 'continue'." Wait for the reply. Tasks 22–24 all run on Opus.

Purpose (owner decision 8): evidence that rules v1 gives sensible results, not just passing tests.

- [ ] **Step 1: Pick the sites with the owner.** Propose ~20 public sites in three groups and ask the owner to confirm or swap them, and to give: **their own site's URL** and a **free Semrush or Ahrefs audit** of it (export or screenshots of the issue list).
  - Strong (~8): well-run brand and documentation sites, several on WordPress (e.g. wordpress.org, a major SEO-plugin vendor's site, a large hosting company's site, a well-known documentation site).
  - Ordinary (~6): small-business WordPress sites the owner knows (local services, agencies).
  - Weak (~5): sites the owner or quick inspection suggests are neglected (old themes, thin pages).
  - Plus the owner's site.
- [ ] **Step 2: Run** each through the CLI, one at a time (polite: 10 pages each), saving output to the scratchpad:

```bash
pnpm --filter @svp/crawler scan <site> > <scratchpad>/calibration/<site>.json
```

- [ ] **Step 3: Judge.** For each site: do the three scores order the groups sensibly (strong > ordinary > weak, allowing exceptions you can explain)? Spot-check 3 flagged issues per site against the live page source (WebFetch or `curl -A "Mozilla/5.0 (compatible; SVPBot/1.0)"`): is each issue real? Note false positives by check id. For the owner's site, list our SEO issues next to Semrush/Ahrefs's and note what each tool found that the other didn't (expected gaps: Core Web Vitals, redirect chains, and site-wide duplicates aren't in v1).
- [ ] **Step 4: Tune** `packages/core/src/scoring/rules-v1/` (weights within tier ranges, thresholds, detection regexes in `packages/crawler/src/extract.ts`) to fix systematic problems only. Each change gets a test that pins the corrected behavior. It stays "v1" (no testers yet, so no stored history to keep explainable). Re-run the affected sites.
- [ ] **Step 5: Record** `docs/scoring/calibration-v1.md`: date; sites by group with the three scores before/after tuning; false positives found and fixes; the comparison with Semrush/Ahrefs; known limitations still open. Run `pnpm --filter @svp/crawler test` (review and update the fixture snapshot with `-u` only if a deliberate rule change moved it) and `pnpm --filter @svp/core test`.
- [ ] **Step 6: Commit** `git add packages docs/scoring && git commit -m "feat(scoring): calibrate rules v1 on real sites"` and push.

---

### Task 23: Design pass on the scan screens (Impeccable)

> Runs on Opus (continuing from Task 22).

- [ ] **Step 1:** Run `/impeccable polish` on `/scan`, `/scan/[id]` (progress, results signed out with "+N more", results signed in, failed, partial), and `/bot`, against DESIGN.md and the Task 16 brief. Keep every name listed in Task 16 Step 2.
- [ ] **Step 2:** `pnpm --filter @svp/web lint && pnpm --filter @svp/web e2e` (axe and CSP guards stay clean). If new reusable patterns appeared, update DESIGN.md through the Impeccable documenter.
- [ ] **Step 3:** `git add -A && git commit -m "feat(web): polish the public scan screens"` and push.

---

### Task 24: Security review and merge

> Runs on Opus.

- [ ] **Step 1:** Full local run: `pnpm typecheck && pnpm lint && pnpm test && pnpm --filter @svp/web e2e`.
- [ ] **Step 2:** Run `/security-review` on the branch. Focus: SSRF guard (DNS pinning, every redirect hop, IP-literal forms, IPv6, ports), the loopback environment gate, Turnstile verification and ordering (before any database work), rate limits and the reuse shortcut, result access by id and the signed-out issue cut-off, CSP and header changes, the send-only pg-boss client in the web app, `public_scans` RLS, untrusted page content in results. Fix confirmed findings with tests.
- [ ] **Step 3:** Push, wait for CI green, mark the PR ready, merge with a merge commit, delete the branch, pull `main`.

---

## Self-review notes

- **Spec coverage:** §1 decisions → Tasks 2 (origin, limits), 6 (training bots info), 5–6 (rules in code), 14 (worker), 13/17/18 (private link, 30 days, reuse), 18 (readiness wording), 22 (calibration). §2 components → Tasks 3–14, 17–18. §3 crawler → Tasks 7–11. §4 scoring → Task 4. §5 checks → Tasks 5–6 (32 checks; weights by tier, tested). §6 flow → Tasks 15, 17–18. §6.1 messages → Task 17. §7 data → Task 13. §8 security → Tasks 7–8, 15, 17, 24. §9 testing → every task; fixture site Tasks 11–12, e2e Task 19, calibration Task 22. §10 screens → Tasks 16, 18, 23. §11 setup → Tasks 15, 20.
- **Deliberate refinements of the spec** (recorded in Task 20 Step 4): stuck scans found by `created_at`; issues carry their tier; rules are a folder; established tier range is 2–10 (heading order weighs 2).
- **Known trade-offs:** the crawler checks robots.txt for `SVPBot` and `*` only; JavaScript-rendered sites score low by design (that is what AI crawlers see); one public scan is a 10-page sample, not a full audit; Core Web Vitals arrive with the PageSpeed integration.
