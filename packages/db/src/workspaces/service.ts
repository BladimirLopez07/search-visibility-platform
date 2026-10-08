import { DomainError, isRole, type Role } from "@svp/core";
import { and, eq } from "drizzle-orm";
import type { DbOrTx } from "../client";
import { writeAudit } from "../audit/service";
import { workspaceMembers, workspaces } from "./schema";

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
