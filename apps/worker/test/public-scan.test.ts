import { RULES_V1 } from "@svp/core";
import { makePage, makeSite } from "@svp/core/testing";
import { CrawlError } from "@svp/crawler";
import { createDb, createPublicScan, getPublicScan, schema } from "@svp/db";
import { inArray } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { runPublicScanMaintenance } from "../src/jobs/public-scan-maintenance";
import { runPublicScan } from "../src/jobs/public-scan";

const { db, close } = createDb(process.env.DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:55322/postgres");
const ids: string[] = [];
afterAll(async () => {
  if (ids.length) await db.delete(schema.publicScans).where(inArray(schema.publicScans.id, ids));
  await close();
});
const newScan = async () => {
  const { id } = await createPublicScan(db, { origin: "https://example.com", ipHash: null, userId: null, scoringVersion: RULES_V1.version });
  ids.push(id);
  return id;
};

describe("runPublicScan()", () => {
  it("crawls with progress, scores with rules v1, and stores the result", async () => {
    const id = await newScan();
    await runPublicScan(id, {
      db,
      crawl: async (origin, onProgress) => {
        expect(origin).toBe("https://example.com");
        await onProgress({ found: 2, done: 1 });
        return { site: makeSite(), pages: [makePage()] };
      },
    });
    const scan = await getPublicScan(db, id);
    expect(scan).toMatchObject({ status: "done", pagesTotal: 2, pagesDone: 1, error: null });
    expect(scan?.result?.scoringVersion).toBe("v1");
  });

  it("turns site problems into a failed scan with their code", async () => {
    const id = await newScan();
    await runPublicScan(id, { db, crawl: async () => Promise.reject(new CrawlError("robots_disallowed")) });
    expect(await getPublicScan(db, id)).toMatchObject({ status: "failed", error: "robots_disallowed" });
  });

  it("rethrows unexpected errors so the queue retries", async () => {
    const id = await newScan();
    await expect(runPublicScan(id, { db, crawl: async () => Promise.reject(new Error("boom")) })).rejects.toThrow("boom");
    expect((await getPublicScan(db, id))?.status).toBe("running");
  });

  it("skips scans that already finished", async () => {
    const id = await newScan();
    await runPublicScan(id, { db, crawl: async () => Promise.reject(new CrawlError("timeout")) });
    const crawl = vi.fn();
    await runPublicScan(id, { db, crawl });
    expect(crawl).not.toHaveBeenCalled();
  });
});

describe("runPublicScanMaintenance()", () => {
  it("reports what it purged and failed", async () => {
    expect(await runPublicScanMaintenance(db)).toEqual({ purged: expect.any(Number), failed: expect.any(Number) });
  });
});
