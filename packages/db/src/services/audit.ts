import type { DbOrTx } from "../client";
import { auditLog } from "../schema";

export type AuditEntry = {
  workspaceId: string | null;
  actorUserId: string | null;
  actorType: "user" | "system" | "wordpress" | "platform_admin";
  action: string;
  targetType?: string;
  targetId?: string;
  metadata?: Record<string, unknown>;
  ip?: string;
};

/** Never put secrets, tokens, or AI keys in metadata. */
export async function writeAudit(db: DbOrTx, entry: AuditEntry): Promise<void> {
  await db.insert(auditLog).values({ ...entry, metadata: entry.metadata ?? {} });
}
