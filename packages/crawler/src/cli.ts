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
        pages: r.pages.map((p) => ({ url: p.url, scores: p.scores, ...(p.blockedBy ? { blockedBy: p.blockedBy } : {}) })),
        issues: r.issues.map((i) => ({ check: i.checkId, points: i.pointsToGain, pages: i.pageCount, example: i.example, urls: i.pages.slice(0, 5) })),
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
