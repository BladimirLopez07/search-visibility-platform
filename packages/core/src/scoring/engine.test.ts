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
    expect(issue).toMatchObject({ pageCount: 1, pages: ["https://example.com/gone"], pointsToGain: 150, example: "Responds 404", blocker: true });
    expect(r.issues.filter((i) => i.checkId !== "status").every((i) => i.blocker === false)).toBe(true);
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
