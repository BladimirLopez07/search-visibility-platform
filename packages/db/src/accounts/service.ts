import { DomainError } from "@svp/core";
import { eq, sql } from "drizzle-orm";
import { writeAudit } from "../audit/service";
import type { DbOrTx } from "../client";
import { platformAdmins } from "./schema";

export async function isPlatformAdmin(db: DbOrTx, userId: string): Promise<boolean> {
  const [row] = await db.select().from(platformAdmins).where(eq(platformAdmins.userId, userId)).limit(1);
  return Boolean(row);
}

/** Trusted read of Supabase Auth users (platform admin tools only). */
export async function findUserByEmail(db: DbOrTx, email: string): Promise<{ id: string; email: string } | null> {
  const rows = await db.execute<{ id: string; email: string }>(
    sql`select id, email from auth.users where lower(email) = ${email.trim().toLowerCase()} limit 1`,
  );
  return rows[0] ?? null;
}

/** The factors are deleted through the Supabase Auth Admin API by the caller; this records who did it. */
export async function recordMfaReset(db: DbOrTx, input: { adminUserId: string; userId: string; factorCount: number }): Promise<void> {
  if (!(await isPlatformAdmin(db, input.adminUserId))) throw new DomainError("forbidden");
  await writeAudit(db, {
    workspaceId: null,
    actorUserId: input.adminUserId,
    actorType: "platform_admin",
    action: "user.mfa_reset",
    targetType: "user",
    targetId: input.userId,
    metadata: { factorCount: input.factorCount },
  });
}
