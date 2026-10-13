import { RULES_V1, score } from "@svp/core";
import { makePage, makeSite } from "@svp/core/testing";
import { inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { close, db } from "../../test/helpers";
import { publicScans } from "./schema";
import {
  createPublicScan,
  failPublicScan,
  failStuckPublicScans,
  findRecentPublicScan,
  finishPublicScan,
  getPublicScan,
  markPublicScanRunning,
  purgeExpiredPublicScans,
  updatePublicScanProgress,
} from "./service";

const ids: string[] = [];
afterAll(async () => {
  if (ids.length) await db.delete(publicScans).where(inArray(publicScans.id, ids));
  await close();
});
const create = async (origin = "https://example.com") => {
  const { id } = await createPublicScan(db, { origin, ipHash: "hash", userId: null, scoringVersion: "v1" });
  ids.push(id);
  return id;
};
const result = () => score(makeSite(), [makePage()], RULES_V1);
const MIN = 60_000;

describe("public scan lifecycle", () => {
  it("goes queued → running → done, with progress and the result", async () => {
    const id = await create();
    expect((await getPublicScan(db, id))?.status).toBe("queued");
    await markPublicScanRunning(db, id);
    await updatePublicScanProgress(db, id, { found: 5, done: 2 });
    expect(await getPublicScan(db, id)).toMatchObject({ status: "running", pagesTotal: 5, pagesDone: 2 });
    const r = result();
    await finishPublicScan(db, id, r);
    const done = await getPublicScan(db, id);
    expect(done).toMatchObject({ status: "done", pagesDone: 1, error: null });
    expect(done?.result?.scores).toEqual(r.scores);
    expect(done?.finishedAt).toBeInstanceOf(Date);
  });

  it("records a failure code, and a finished scan never changes again", async () => {
    const id = await create();
    await markPublicScanRunning(db, id);
    await failPublicScan(db, id, "timeout");
    await finishPublicScan(db, id, result());
    expect(await getPublicScan(db, id)).toMatchObject({ status: "failed", error: "timeout", result: null });
  });

  it("returns null for unknown ids", async () => {
    expect(await getPublicScan(db, "00000000-0000-4000-8000-000000000000")).toBeNull();
  });
});

describe("findRecentPublicScan()", () => {
  it("reuses a finished scan of the same origin and scoring version from the last hour", async () => {
    const origin = `https://reuse-${Date.now()}.example`;
    const id = await create(origin);
    expect(await findRecentPublicScan(db, origin, "v1")).toBeNull();
    await markPublicScanRunning(db, id);
    await finishPublicScan(db, id, result());
    expect(await findRecentPublicScan(db, origin, "v1")).toEqual({ id });
    expect(await findRecentPublicScan(db, origin, "v2")).toBeNull();
    expect(await findRecentPublicScan(db, origin, "v1", new Date(Date.now() + 61 * MIN))).toBeNull();
  });
});

describe("maintenance", () => {
  it("purges results older than 30 days and fails scans stuck for 3 minutes", async () => {
    const origin = `https://old-${Date.now()}.example`;
    const [old] = await db.insert(publicScans).values({ origin, scoringVersion: "v1", createdAt: new Date(Date.now() - 31 * 86_400_000) }).returning();
    const [stuck] = await db.insert(publicScans).values({ origin, scoringVersion: "v1", status: "running", createdAt: new Date(Date.now() - 5 * MIN) }).returning();
    ids.push(old!.id, stuck!.id);
    const fresh = await create(origin);

    expect(await purgeExpiredPublicScans(db)).toBeGreaterThanOrEqual(1);
    expect(await getPublicScan(db, old!.id)).toBeNull();
    expect(await failStuckPublicScans(db)).toBeGreaterThanOrEqual(1);
    expect(await getPublicScan(db, stuck!.id)).toMatchObject({ status: "failed", error: "internal" });
    expect((await getPublicScan(db, fresh))?.status).toBe("queued");
  });
});
