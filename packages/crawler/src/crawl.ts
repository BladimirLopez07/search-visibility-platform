import { AI_SEARCH_BOTS, AI_TRAINING_BOTS, CRAWLER_BOT, isListingUrl, sameSite, urlKey, type PageFacts, type PublicScanError, type SiteFacts } from "@svp/core";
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
  /** Time limit per sitemap file; child sitemaps are read in parallel. */
  sitemapTimeoutMs?: number;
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
    const sitemap = await loadSitemap(fetcher, origin, robots, opts.sitemapTimeoutMs ?? SITEMAP_TIMEOUT_MS);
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
      // Not finding a page in a sitemap we only partly read proves nothing.
      page.inSitemap = !sitemap.found ? null : sitemapKeys.has(key(page.finalUrl)) ? true : sitemap.complete ? false : null;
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
  // Firewalls and bot protection (Cloudflare, security plugins) refuse unknown crawlers while browsers get through.
  if (res.status === 401 || res.status === 403 || res.status === 429) throw new CrawlError("blocked_by_site");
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
  // Content pages first; archives and indexes only fill the sample when there aren't enough.
  return [...out.filter((u) => !isListingUrl(u)), ...out.filter((u) => isListingUrl(u))];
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

const SITEMAP_TIMEOUT_MS = 5_000;
const SITEMAP_CHILDREN = 3;
const SITEMAP_URLS = 5_000;

/** `complete` is false when some of the sitemap wasn't read (too many, too slow, or too large child sitemaps). */
async function loadSitemap(fetcher: Fetcher, origin: string, robots: Robots, timeoutMs: number): Promise<{ found: boolean; complete: boolean; urls: string[] }> {
  const first = robots.sitemaps.find((u) => sameSite(u, origin)) ?? `${origin}/sitemap.xml`;
  const xml = await readText(fetcher, first, timeoutMs);
  if (!xml) return { found: false, complete: true, urls: [] };
  const parsed = parseSitemap(xml);
  const children = parsed.sitemaps.filter((u) => sameSite(u, origin));
  const read = await Promise.all(children.slice(0, SITEMAP_CHILDREN).map((child) => readText(fetcher, child, timeoutMs)));
  const urls = [...parsed.urls, ...read.flatMap((childXml) => (childXml ? parseSitemap(childXml).urls : []))];
  const complete = children.length <= SITEMAP_CHILDREN && read.every(Boolean) && urls.length <= SITEMAP_URLS;
  return { found: parsed.urls.length > 0 || parsed.sitemaps.length > 0, complete, urls: urls.slice(0, SITEMAP_URLS) };
}

async function readText(fetcher: Fetcher, url: string, timeoutMs?: number): Promise<string | null> {
  try {
    const res = await fetcher.fetch(url, "text", { timeoutMs });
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
