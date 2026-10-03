import {
  accessCodeHint,
  can,
  DomainError,
  FREE_PLAN_ID,
  generateAccessCode,
  hashAccessCode,
  normalizeAccessCode,
} from "@svp/core";
import { and, eq } from "drizzle-orm";
import type { DbOrTx } from "../client";
import { accessCodes, codeRedemptions, entitlements, plans, platformAdmins } from "../schema";
import { writeAudit } from "./audit";
import { getMemberRole } from "./workspaces";

const DAY_MS = 86_400_000;

export async function isPlatformAdmin(db: DbOrTx, userId: string): Promise<boolean> {
  const [row] = await db.select().from(platformAdmins).where(eq(platformAdmins.userId, userId)).limit(1);
  return Boolean(row);
}

export type CreateAccessCodeInput = {
  adminUserId: string;
  planId: string;
  durationDays: number;
  maxRedemptions: number;
  expiresAt: Date | null;
  note?: string;
};

/** Returns the plaintext code exactly once; only its hash is stored. */
export async function createAccessCode(db: DbOrTx, input: CreateAccessCodeInput, now: Date = new Date()) {
  if (!(await isPlatformAdmin(db, input.adminUserId))) throw new DomainError("forbidden");
  if (!Number.isInteger(input.durationDays) || input.durationDays < 1 || input.durationDays > 3650)
    throw new DomainError("invalid_duration", "Duration must be 1–3650 days.");
  if (!Number.isInteger(input.maxRedemptions) || input.maxRedemptions < 1 || input.maxRedemptions > 10_000)
    throw new DomainError("invalid_max_redemptions", "Max redemptions must be 1–10000.");
  if (input.expiresAt && input.expiresAt <= now) throw new DomainError("invalid_expiry", "Expiry must be in the future.");
  if (input.planId === FREE_PLAN_ID) throw new DomainError("invalid_plan");
  const [plan] = await db.select({ id: plans.id }).from(plans).where(eq(plans.id, input.planId)).limit(1);
  if (!plan) throw new DomainError("invalid_plan");

  const code = generateAccessCode();
  const body = normalizeAccessCode(code);
  if (!body) throw new Error("generated an invalid access code");

  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(accessCodes)
      .values({
        codeHash: hashAccessCode(body),
        codeHint: accessCodeHint(body),
        planId: input.planId,
        durationDays: input.durationDays,
        maxRedemptions: input.maxRedemptions,
        expiresAt: input.expiresAt,
        note: input.note ?? null,
        createdBy: input.adminUserId,
      })
      .returning({ id: accessCodes.id });
    if (!row) throw new Error("access code insert returned no row");
    await writeAudit(tx, {
      workspaceId: null,
      actorUserId: input.adminUserId,
      actorType: "platform_admin",
      action: "access_code.created",
      targetType: "access_code",
      targetId: row.id,
      metadata: { planId: input.planId, durationDays: input.durationDays, maxRedemptions: input.maxRedemptions },
    });
    return { id: row.id, code };
  });
}

export async function revokeAccessCode(db: DbOrTx, input: { adminUserId: string; codeId: string }, now: Date = new Date()) {
  if (!(await isPlatformAdmin(db, input.adminUserId))) throw new DomainError("forbidden");
  await db.transaction(async (tx) => {
    const updated = await tx
      .update(accessCodes)
      .set({ revokedAt: now })
      .where(eq(accessCodes.id, input.codeId))
      .returning({ id: accessCodes.id });
    if (!updated.length) throw new DomainError("not_found");
    await writeAudit(tx, {
      workspaceId: null,
      actorUserId: input.adminUserId,
      actorType: "platform_admin",
      action: "access_code.revoked",
      targetType: "access_code",
      targetId: input.codeId,
    });
  });
}

export async function redeemAccessCode(
  db: DbOrTx,
  input: { userId: string; workspaceId: string; code: string },
  now: Date = new Date(),
): Promise<{ entitlementId: string; planId: string; endsAt: Date }> {
  const body = normalizeAccessCode(input.code);
  if (!body) throw new DomainError("invalid_code");
  const role = await getMemberRole(db, input.workspaceId, input.userId);
  if (!role || !can(role, "billing.manage")) throw new DomainError("forbidden");

  return db.transaction(async (tx) => {
    const [code] = await tx.select().from(accessCodes).where(eq(accessCodes.codeHash, hashAccessCode(body))).limit(1).for("update");
    if (!code) throw new DomainError("invalid_code");
    if (code.revokedAt) throw new DomainError("code_revoked");
    if (code.expiresAt && code.expiresAt <= now) throw new DomainError("code_expired");
    const [already] = await tx
      .select({ id: codeRedemptions.id })
      .from(codeRedemptions)
      .where(and(eq(codeRedemptions.accessCodeId, code.id), eq(codeRedemptions.workspaceId, input.workspaceId)))
      .limit(1);
    if (already) throw new DomainError("already_redeemed");
    if (code.redeemedCount >= code.maxRedemptions) throw new DomainError("code_used_up");

    await tx.update(accessCodes).set({ redeemedCount: code.redeemedCount + 1 }).where(eq(accessCodes.id, code.id));
    await tx.insert(codeRedemptions).values({ accessCodeId: code.id, workspaceId: input.workspaceId, userId: input.userId });
    const endsAt = new Date(now.getTime() + code.durationDays * DAY_MS);
    const [ent] = await tx
      .insert(entitlements)
      .values({
        workspaceId: input.workspaceId,
        planId: code.planId,
        source: "code",
        startsAt: now,
        endsAt,
        accessCodeId: code.id,
        createdBy: input.userId,
      })
      .returning({ id: entitlements.id });
    if (!ent) throw new Error("entitlement insert returned no row");
    await writeAudit(tx, {
      workspaceId: input.workspaceId,
      actorUserId: input.userId,
      actorType: "user",
      action: "access_code.redeemed",
      targetType: "access_code",
      targetId: code.id,
      metadata: { planId: code.planId, endsAt: endsAt.toISOString() },
    });
    return { entitlementId: ent.id, planId: code.planId, endsAt };
  });
}
