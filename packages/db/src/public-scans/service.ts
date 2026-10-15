import {
  PUBLIC_SCAN_RETENTION_DAYS,
  PUBLIC_SCAN_REUSE_MINUTES,
  PUBLIC_SCAN_STUCK_MINUTES,
  type PublicScanError,
  type ScanResult,
} from "@svp/core";
import { and, desc, eq, gt, inArray, lt } from "drizzle-orm";
import type { DbOrTx } from "../client";
import { publicScans } from "./schema";

const MIN = 60_000;
const ACTIVE = ["queued", "running"] as const;
export type PublicScanRow = typeof publicScans.$inferSelect;

export async function createPublicScan(
  db: DbOrTx,
  input: { origin: string; ipHash: string | null; userId: string | null; scoringVersion: string },
): Promise<{ id: string }> {
  const [row] = await db.insert(publicScans).values(input).returning({ id: publicScans.id });
  if (!row) throw new Error("public scan insert returned no row");
  return row;
}

/** Trusted read by id: the random id is the capability. Callers validate it's a UUID. */
export async function getPublicScan(db: DbOrTx, id: string): Promise<PublicScanRow | null> {
  const [row] = await db.select().from(publicScans).where(eq(publicScans.id, id)).limit(1);
  return row ?? null;
}

/** A finished scan of this origin with this scoring version from the last hour, to reuse instead of crawling again. */
export async function findRecentPublicScan(db: DbOrTx, origin: string, scoringVersion: string, now: Date = new Date()): Promise<{ id: string } | null> {
  const [row] = await db
    .select({ id: publicScans.id })
    .from(publicScans)
    .where(
      and(
        eq(publicScans.origin, origin),
        eq(publicScans.scoringVersion, scoringVersion),
        eq(publicScans.status, "done"),
        gt(publicScans.createdAt, new Date(now.getTime() - PUBLIC_SCAN_REUSE_MINUTES * MIN)),
      ),
    )
    .orderBy(desc(publicScans.createdAt))
    .limit(1);
  return row ?? null;
}

export async function markPublicScanRunning(db: DbOrTx, id: string, now: Date = new Date()): Promise<void> {
  await db.update(publicScans).set({ status: "running", startedAt: now }).where(and(eq(publicScans.id, id), inArray(publicScans.status, [...ACTIVE])));
}

export async function updatePublicScanProgress(db: DbOrTx, id: string, p: { found: number; done: number }): Promise<void> {
  await db.update(publicScans).set({ pagesTotal: p.found, pagesDone: p.done }).where(and(eq(publicScans.id, id), eq(publicScans.status, "running")));
}

export async function finishPublicScan(db: DbOrTx, id: string, result: ScanResult, now: Date = new Date()): Promise<void> {
  await db
    .update(publicScans)
    .set({ status: "done", result, pagesDone: result.pagesScanned, error: null, finishedAt: now })
    .where(and(eq(publicScans.id, id), eq(publicScans.status, "running")));
}

export async function failPublicScan(db: DbOrTx, id: string, error: PublicScanError, now: Date = new Date()): Promise<void> {
  await db.update(publicScans).set({ status: "failed", error, finishedAt: now }).where(and(eq(publicScans.id, id), inArray(publicScans.status, [...ACTIVE])));
}

/** Retention (spec 2A §7): results are deleted after 30 days. */
export async function purgeExpiredPublicScans(db: DbOrTx, now: Date = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - PUBLIC_SCAN_RETENTION_DAYS * 86_400_000);
  return (await db.delete(publicScans).where(lt(publicScans.createdAt, cutoff)).returning({ id: publicScans.id })).length;
}

/** A scan still queued or running 3 minutes after it was created has lost its worker. */
export async function failStuckPublicScans(db: DbOrTx, now: Date = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - PUBLIC_SCAN_STUCK_MINUTES * MIN);
  const rows = await db
    .update(publicScans)
    .set({ status: "failed", error: "internal", finishedAt: now })
    .where(and(inArray(publicScans.status, [...ACTIVE]), lt(publicScans.createdAt, cutoff)))
    .returning({ id: publicScans.id });
  return rows.length;
}
