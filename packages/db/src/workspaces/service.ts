import { DomainError, isRole, usesSeat, type Role, type SeatPlan } from "@svp/core";
import { and, asc, eq, gt, isNull, sql } from "drizzle-orm";
import { profiles } from "../accounts/schema";
import { writeAudit } from "../audit/service";
import type { DbOrTx } from "../client";
import { invitations, workspaceMembers, workspaces } from "./schema";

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

export type MemberRow = { userId: string; role: Role; email: string | null; fullName: string | null; joinedAt: Date };

/** Trusted read (bypasses RLS): call only after checking the caller can see this workspace's members. */
export async function listMembers(db: DbOrTx, workspaceId: string): Promise<MemberRow[]> {
  return db
    .select({
      userId: workspaceMembers.userId,
      role: workspaceMembers.role,
      email: sql<string | null>`(select u.email from auth.users u where u.id = ${workspaceMembers.userId})`,
      fullName: profiles.fullName,
      joinedAt: workspaceMembers.createdAt,
    })
    .from(workspaceMembers)
    .leftJoin(profiles, eq(profiles.userId, workspaceMembers.userId))
    .where(eq(workspaceMembers.workspaceId, workspaceId))
    .orderBy(asc(workspaceMembers.createdAt));
}

/** Members and live (unaccepted, unexpired) invites that take a seat on this plan. */
export async function countSeatsUsed(db: DbOrTx, workspaceId: string, plan: SeatPlan, now: Date = new Date()): Promise<number> {
  const members = await db.select({ role: workspaceMembers.role }).from(workspaceMembers).where(eq(workspaceMembers.workspaceId, workspaceId));
  const pending = await db
    .select({ role: invitations.role })
    .from(invitations)
    .where(and(eq(invitations.workspaceId, workspaceId), isNull(invitations.acceptedAt), gt(invitations.expiresAt, now)));
  return [...members, ...pending].filter((r) => usesSeat(r.role, plan)).length;
}

export type UserWorkspace = { id: string; name: string; role: Role };

/** Pass an `asUser` transaction from the web app so RLS applies. */
export async function listUserWorkspaces(db: DbOrTx, userId: string): Promise<UserWorkspace[]> {
  return db
    .select({ id: workspaces.id, name: workspaces.name, role: workspaceMembers.role })
    .from(workspaceMembers)
    .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
    .where(eq(workspaceMembers.userId, userId))
    .orderBy(asc(workspaceMembers.createdAt));
}
