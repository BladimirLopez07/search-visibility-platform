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
