import { DomainError, FREE_PLAN_ID, isRole, resolveActivePlanId, type Role } from "@svp/core";
import { and, eq } from "drizzle-orm";
import type { DbOrTx } from "../client";
import { entitlements, plans, workspaceMembers, workspaces } from "../schema";
import { writeAudit } from "./audit";

export async function createWorkspace(db: DbOrTx, input: { userId: string; name: string }) {
  const name = input.name.trim();
  if (name.length < 1 || name.length > 80) throw new DomainError("invalid_name", "Workspace name must be 1–80 characters.");
  return db.transaction(async (tx) => {
    const [ws] = await tx.insert(workspaces).values({ name, createdBy: input.userId }).returning();
    if (!ws) throw new Error("workspace insert returned no row");
    await tx.insert(workspaceMembers).values({ workspaceId: ws.id, userId: input.userId, role: "owner" });
    await writeAudit(tx, {
      workspaceId: ws.id,
      actorUserId: input.userId,
      actorType: "user",
      action: "workspace.created",
      targetType: "workspace",
      targetId: ws.id,
    });
    return ws;
  });
}

export async function getMemberRole(db: DbOrTx, workspaceId: string, userId: string): Promise<Role | null> {
  const [row] = await db
    .select({ role: workspaceMembers.role })
    .from(workspaceMembers)
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)))
    .limit(1);
  return row && isRole(row.role) ? row.role : null;
}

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
