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
