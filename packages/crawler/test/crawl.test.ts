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
