import { PLANS } from "@svp/core";
import type { DbOrTx } from "./client";
import { plans } from "./schema";

/** Idempotent: inserts missing plans, leaves existing rows (which may have been tuned) untouched. */
export async function seedPlans(db: DbOrTx): Promise<void> {
  await db
    .insert(plans)
    .values(PLANS.map((p) => ({ id: p.id, name: p.name, rank: p.rank, isPublic: p.isPublic, limits: p.limits, features: p.features })))
    .onConflictDoNothing({ target: plans.id });
}
