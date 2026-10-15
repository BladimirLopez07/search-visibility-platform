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
    // Calibration 2026-10-14: Cloudflare's email-protection link was scanned as a broken page.
    for (const path of ["/cdn-cgi/l/email-protection", "/wp-admin/", "/wp-json/wp/v2/posts", "/feed/", "/blog/feed"]) {
      expect(isCrawlable(`https://example.com${path}`), path).toBe(false);
    }
    expect(isCrawlable("https://example.com/feedback")).toBe(true);
  });
});
