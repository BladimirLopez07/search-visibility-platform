import {
  can,
  checkMemberChange,
  checkSeat,
  DomainError,
  generateInviteToken,
  hashInviteToken,
  INVITE_TTL_DAYS,
  isInviteRole,
  isRole,
  seatPlanOf,
  usesSeat,
  type InviteRole,
  type Role,
  type SeatPlan,
} from "@svp/core";
import { and, asc, eq, gt, isNull, sql } from "drizzle-orm";
import { profiles } from "../accounts/schema";
import { writeAudit } from "../audit/service";
import type { DbOrTx } from "../client";
import { getWorkspacePlan } from "../plans/service";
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

const DAY_MS = 86_400_000;

/** Serializes seat-changing writes per workspace so two at once can't both take the last seat. */
const lockWorkspace = (tx: DbOrTx, workspaceId: string) => tx.execute(sql`select pg_advisory_xact_lock(hashtext(${workspaceId}))`);

async function requireManager(db: DbOrTx, workspaceId: string, userId: string): Promise<Role> {
  const role = await getMemberRole(db, workspaceId, userId);
  if (!role || !can(role, "members.manage")) throw new DomainError("forbidden");
  return role;
}

export type CreateInvitationInput = { actorUserId: string; workspaceId: string; email: string; role: InviteRole };

/** Returns the plaintext token exactly once; only its hash is stored. */
export async function createInvitation(
  db: DbOrTx,
  input: CreateInvitationInput,
  now: Date = new Date(),
): Promise<{ id: string; token: string; expiresAt: Date }> {
  const email = input.email.trim().toLowerCase();
  if (!isInviteRole(input.role)) throw new DomainError("invalid_role");
  await requireManager(db, input.workspaceId, input.actorUserId);

  return db.transaction(async (tx) => {
    await lockWorkspace(tx, input.workspaceId);
    const [member] = await tx
      .select({ userId: workspaceMembers.userId })
      .from(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.workspaceId, input.workspaceId),
          sql`${workspaceMembers.userId} in (select u.id from auth.users u where lower(u.email) = ${email})`,
        ),
      )
      .limit(1);
    if (member) throw new DomainError("already_member");
    const [pending] = await tx
      .select({ id: invitations.id })
      .from(invitations)
      .where(and(eq(invitations.workspaceId, input.workspaceId), eq(invitations.email, email), isNull(invitations.acceptedAt), gt(invitations.expiresAt, now)))
      .limit(1);
    if (pending) throw new DomainError("already_invited");

    const plan = seatPlanOf(await getWorkspacePlan(tx, input.workspaceId, now));
    const decision = checkSeat(input.role, plan, await countSeatsUsed(tx, input.workspaceId, plan, now));
    if (decision !== "ok") throw new DomainError(decision);

    const token = generateInviteToken();
    const expiresAt = new Date(now.getTime() + INVITE_TTL_DAYS * DAY_MS);
    const [row] = await tx
      .insert(invitations)
      .values({ workspaceId: input.workspaceId, email, role: input.role, tokenHash: hashInviteToken(token), invitedBy: input.actorUserId, expiresAt })
      .returning({ id: invitations.id });
    if (!row) throw new Error("invitation insert returned no row");
    await writeAudit(tx, {
      workspaceId: input.workspaceId,
      actorUserId: input.actorUserId,
      actorType: "user",
      action: "invitation.created",
      targetType: "invitation",
      targetId: row.id,
      metadata: { role: input.role },
    });
    return { id: row.id, token, expiresAt };
  });
}

export type PendingInvitation = { id: string; email: string; role: Role; expiresAt: Date };

export async function listPendingInvitations(db: DbOrTx, workspaceId: string, now: Date = new Date()): Promise<PendingInvitation[]> {
  return db
    .select({ id: invitations.id, email: invitations.email, role: invitations.role, expiresAt: invitations.expiresAt })
    .from(invitations)
    .where(and(eq(invitations.workspaceId, workspaceId), isNull(invitations.acceptedAt), gt(invitations.expiresAt, now)))
    .orderBy(asc(invitations.createdAt));
}

export async function revokeInvitation(db: DbOrTx, input: { actorUserId: string; workspaceId: string; invitationId: string }): Promise<void> {
  await requireManager(db, input.workspaceId, input.actorUserId);
  await db.transaction(async (tx) => {
    const deleted = await tx
      .delete(invitations)
      .where(and(eq(invitations.id, input.invitationId), eq(invitations.workspaceId, input.workspaceId), isNull(invitations.acceptedAt)))
      .returning({ id: invitations.id });
    if (!deleted.length) throw new DomainError("not_found");
    await writeAudit(tx, {
      workspaceId: input.workspaceId,
      actorUserId: input.actorUserId,
      actorType: "user",
      action: "invitation.revoked",
      targetType: "invitation",
      targetId: input.invitationId,
    });
  });
}

export type InvitationView = {
  id: string;
  workspaceId: string;
  workspaceName: string;
  role: Role;
  email: string;
  status: "valid" | "expired" | "accepted";
};

/** For the invite page. Only someone holding the token can look it up. */
export async function getInvitationForToken(db: DbOrTx, token: string, now: Date = new Date()): Promise<InvitationView | null> {
  const [row] = await db
    .select({
      id: invitations.id,
      workspaceId: invitations.workspaceId,
      workspaceName: workspaces.name,
      role: invitations.role,
      email: invitations.email,
      expiresAt: invitations.expiresAt,
      acceptedAt: invitations.acceptedAt,
    })
    .from(invitations)
    .innerJoin(workspaces, eq(workspaces.id, invitations.workspaceId))
    .where(eq(invitations.tokenHash, hashInviteToken(token)))
    .limit(1);
  if (!row) return null;
  const status = row.acceptedAt ? "accepted" : row.expiresAt <= now ? "expired" : "valid";
  return { id: row.id, workspaceId: row.workspaceId, workspaceName: row.workspaceName, role: row.role, email: row.email, status };
}

/** `email` must be the signed-in user's verified email (from the session), never form input. */
export async function acceptInvitation(
  db: DbOrTx,
  input: { token: string; userId: string; email: string },
  now: Date = new Date(),
): Promise<{ workspaceId: string }> {
  return db.transaction(async (tx) => {
    const [inv] = await tx.select().from(invitations).where(eq(invitations.tokenHash, hashInviteToken(input.token))).limit(1).for("update");
    if (!inv) throw new DomainError("invalid_invite");
    if (inv.acceptedAt) throw new DomainError("invite_used");
    if (inv.expiresAt <= now) throw new DomainError("invite_expired");
    if (inv.email !== input.email.trim().toLowerCase()) throw new DomainError("wrong_email");
    const existing = await getMemberRole(tx, inv.workspaceId, input.userId);
    if (!existing) {
      // The seat was reserved when the invite was created, so seats aren't re-checked here.
      await tx.insert(workspaceMembers).values({ workspaceId: inv.workspaceId, userId: input.userId, role: inv.role });
    }
    await tx.update(invitations).set({ acceptedAt: now }).where(eq(invitations.id, inv.id));
    await writeAudit(tx, {
      workspaceId: inv.workspaceId,
      actorUserId: input.userId,
      actorType: "user",
      action: "invitation.accepted",
      targetType: "invitation",
      targetId: inv.id,
      metadata: { role: inv.role, alreadyMember: Boolean(existing) },
    });
    return { workspaceId: inv.workspaceId };
  });
}

async function ownerCount(tx: DbOrTx, workspaceId: string): Promise<number> {
  const rows = await tx
    .select({ userId: workspaceMembers.userId })
    .from(workspaceMembers)
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.role, "owner")));
  return rows.length;
}

export async function changeMemberRole(
  db: DbOrTx,
  input: { actorUserId: string; workspaceId: string; userId: string; role: InviteRole },
  now: Date = new Date(),
): Promise<void> {
  if (!isInviteRole(input.role)) throw new DomainError("invalid_role");
  await db.transaction(async (tx) => {
    await lockWorkspace(tx, input.workspaceId);
    const actor = await getMemberRole(tx, input.workspaceId, input.actorUserId);
    if (!actor) throw new DomainError("forbidden");
    const target = await getMemberRole(tx, input.workspaceId, input.userId);
    if (!target) throw new DomainError("not_found");
    const decision = checkMemberChange(actor, target, input.role);
    if (decision !== "ok") throw new DomainError(decision);
    if (target === input.role) return;
    if (target === "owner" && (await ownerCount(tx, input.workspaceId)) <= 1) throw new DomainError("last_owner");

    const plan = seatPlanOf(await getWorkspacePlan(tx, input.workspaceId, now));
    const usedByOthers = (await countSeatsUsed(tx, input.workspaceId, plan, now)) - (usesSeat(target, plan) ? 1 : 0);
    const seat = checkSeat(input.role, plan, usedByOthers);
    if (seat !== "ok") throw new DomainError(seat);

    await tx
      .update(workspaceMembers)
      .set({ role: input.role })
      .where(and(eq(workspaceMembers.workspaceId, input.workspaceId), eq(workspaceMembers.userId, input.userId)));
    await writeAudit(tx, {
      workspaceId: input.workspaceId,
      actorUserId: input.actorUserId,
      actorType: "user",
      action: "member.role_changed",
      targetType: "user",
      targetId: input.userId,
      metadata: { from: target, to: input.role },
    });
  });
}

export async function removeMember(db: DbOrTx, input: { actorUserId: string; workspaceId: string; userId: string }): Promise<void> {
  await db.transaction(async (tx) => {
    await lockWorkspace(tx, input.workspaceId);
    const actor = await getMemberRole(tx, input.workspaceId, input.actorUserId);
    if (!actor) throw new DomainError("forbidden");
    const target = await getMemberRole(tx, input.workspaceId, input.userId);
    if (!target) throw new DomainError("not_found");
    const decision = checkMemberChange(actor, target, null);
    if (decision !== "ok") throw new DomainError(decision);
    if (target === "owner" && (await ownerCount(tx, input.workspaceId)) <= 1) throw new DomainError("last_owner");
    await tx.delete(workspaceMembers).where(and(eq(workspaceMembers.workspaceId, input.workspaceId), eq(workspaceMembers.userId, input.userId)));
    await writeAudit(tx, {
      workspaceId: input.workspaceId,
      actorUserId: input.actorUserId,
      actorType: "user",
      action: "member.removed",
      targetType: "user",
      targetId: input.userId,
      metadata: { role: target },
    });
  });
}
