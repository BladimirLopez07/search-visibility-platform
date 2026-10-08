import { sql } from "drizzle-orm";
import { index, jsonb, pgEnum, pgPolicy, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { authenticatedRole } from "drizzle-orm/supabase";
import { workspaces } from "../workspaces/schema";

export const auditActorType = pgEnum("audit_actor_type", ["user", "system", "wordpress", "platform_admin"]);

export const auditLog = pgTable(
  "audit_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").references(() => workspaces.id, { onDelete: "set null" }),
    actorUserId: uuid("actor_user_id"),
    actorType: auditActorType("actor_type").notNull(),
    action: text("action").notNull(),
    targetType: text("target_type"),
    targetId: text("target_id"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    ip: text("ip"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("audit_log_workspace_created_idx").on(t.workspaceId, t.createdAt),
    pgPolicy("audit_select_owner_admin", {
      for: "select",
      to: authenticatedRole,
      using: sql`${t.workspaceId} is not null and app.has_role(${t.workspaceId}, array['owner','admin'])`,
    }),
  ],
);
