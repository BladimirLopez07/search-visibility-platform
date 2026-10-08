import { FREE_PLAN_ID, PLANS, resolveActivePlanId } from "@svp/core";
import { eq } from "drizzle-orm";
import type { DbOrTx } from "../client";
import { entitlements, plans } from "./schema";

/** The active plan plus when it ends (null = no end) and where it came from (null on Free). */
export async function getWorkspacePlanStatus(db: DbOrTx, workspaceId: string, now: Date = new Date()) {
  const ents = await db
    .select({ planId: entitlements.planId, startsAt: entitlements.startsAt, endsAt: entitlements.endsAt, source: entitlements.source })
    .from(entitlements)
    .where(eq(entitlements.workspaceId, workspaceId));
  const plan = await getWorkspacePlan(db, workspaceId, now);
  const granting = ents.filter((e) => e.planId === plan.id && e.startsAt <= now && (e.endsAt === null || e.endsAt > now));
  if (granting.length === 0) return { plan, endsAt: null, source: null };
  const open = granting.find((e) => e.endsAt === null);
  const last = open ?? granting.reduce((a, b) => (b.endsAt! > a.endsAt! ? b : a));
  return { plan, endsAt: last.endsAt, source: last.source };
}

export async function getWorkspacePlan(db: DbOrTx, workspaceId: string, now: Date = new Date()) {
  const ents = await db
    .select({ planId: entitlements.planId, startsAt: entitlements.startsAt, endsAt: entitlements.endsAt })
    .from(entitlements)
    .where(eq(entitlements.workspaceId, workspaceId));
  const planId = resolveActivePlanId(ents, now);
  const [plan] = await db.select().from(plans).where(eq(plans.id, planId)).limit(1);
  if (plan) return plan;
  const [free] = await db.select().from(plans).where(eq(plans.id, FREE_PLAN_ID)).limit(1);
  if (!free) throw new Error("Plans are not seeded");
  return free;
}

/** Idempotent: inserts missing plans, leaves existing rows (which may have been tuned) untouched. */
export async function seedPlans(db: DbOrTx): Promise<void> {
  await db
    .insert(plans)
    .values(PLANS.map((p) => ({ id: p.id, name: p.name, rank: p.rank, isPublic: p.isPublic, limits: p.limits, features: p.features })))
    .onConflictDoNothing({ target: plans.id });
}
