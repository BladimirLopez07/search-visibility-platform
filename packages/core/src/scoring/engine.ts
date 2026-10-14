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
      blocker: Boolean(c.scope === "page" && c.blocker),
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
