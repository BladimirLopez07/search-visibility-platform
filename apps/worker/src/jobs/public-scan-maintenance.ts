import { failStuckPublicScans, purgeExpiredPublicScans, type DbOrTx } from "@svp/db";

/** Every 5 minutes: delete results older than 30 days; fail scans whose worker was lost. */
export async function runPublicScanMaintenance(db: DbOrTx, now: Date = new Date()): Promise<{ purged: number; failed: number }> {
  return { purged: await purgeExpiredPublicScans(db, now), failed: await failStuckPublicScans(db, now) };
}
