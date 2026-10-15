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
