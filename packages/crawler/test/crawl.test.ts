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

describe("crawlSite() with a slow sitemap", () => {
  // Calibration 2026-10-14: wpbeginner.com's 5 MB child sitemaps used up the whole crawl budget.
  it("doesn't let child sitemaps use up the crawl, and treats an unread sitemap as unknown", async () => {
    const xml = { "content-type": "application/xml" };
    const server = await startServer({
      "/": { body: '<title>Home</title><a href="/a">A</a><a href="/b">B</a>' },
      "/a": { body: "<title>A</title>" },
      "/b": { body: "<title>B</title>" },
      "/sitemap.xml": {
        headers: xml,
        body: '<sitemapindex><sitemap><loc>__ORIGIN__/fast.xml</loc></sitemap><sitemap><loc>__ORIGIN__/slow.xml</loc></sitemap></sitemapindex>',
      },
      "/fast.xml": { headers: xml, body: "<urlset><url><loc>__ORIGIN__/a</loc></url></urlset>" },
      "/slow.xml": { headers: xml, body: "<urlset><url><loc>__ORIGIN__/b</loc></url></urlset>", delayMs: 3_000 },
    });
    const origin = server.origin;
    // Routes can't know the port up front, so rewrite the placeholder on the fly.
    server.rewrite((body) => body.replaceAll("__ORIGIN__", origin));
    const started = Date.now();
    const { site: facts, pages } = await crawlSite(`${origin}/`, options(server.port, { budgetMs: 2_500, sitemapTimeoutMs: 300 }));
    expect(Date.now() - started).toBeLessThan(2_500);
    expect(pages.map((p) => path(p.finalUrl))).toEqual(["/", "/a", "/b"]);
    expect(facts.partial).toBe(false);
    const inSitemap = Object.fromEntries(pages.map((p) => [path(p.finalUrl), p.inSitemap]));
    expect(inSitemap).toEqual({ "/": null, "/a": true, "/b": null });
    await server.close();
  });
});

describe("crawlSite() page choice", () => {
  // Calibration 2026-10-14: blog navigation is mostly category links, so the sample was mostly archive pages.
  it("samples content pages before listing pages", async () => {
    const server = await startServer({
      "/": { body: '<title>Home</title><nav><a href="/category/news/">News</a><a href="/blog/">Blog</a></nav><a href="/how-to-scan">How to scan</a>' },
      "/category/news/": { body: "<title>News</title>" },
      "/blog/": { body: "<title>Blog</title>" },
      "/how-to-scan": { body: "<title>How to scan</title>" },
    });
    const { pages } = await crawlSite(`${server.origin}/`, options(server.port, { pageCap: 2 }));
    expect(pages.map((p) => path(p.finalUrl))).toEqual(["/", "/how-to-scan"]);
    const all = await crawlSite(`${server.origin}/`, options(server.port));
    expect(all.pages.map((p) => path(p.finalUrl))).toEqual(["/", "/how-to-scan", "/category/news/", "/blog/"]);
    await server.close();
  });
});

describe("crawlSite() failures", () => {
  // Calibration 2026-10-14: 3 of 18 sites' firewalls answered 403 to SVPBot and 200 to browsers.
  it("reports a firewall refusal on the homepage as blocked_by_site, not unreachable", async () => {
    for (const status of [401, 403, 429]) {
      const server = await startServer({ "/": { status, body: "Forbidden" } });
      await expect(crawlSite(`${server.origin}/`, options(server.port))).rejects.toMatchObject({ code: "blocked_by_site" });
      await server.close();
    }
  });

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
