import { sql } from "drizzle-orm";
import { check, index, integer, pgPolicy, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { authenticatedRole, authUsers } from "drizzle-orm/supabase";
import { createdAt } from "../columns";
import { plans } from "../plans/schema";
import { workspaces } from "../workspaces/schema";

export const accessCodes = pgTable(
  "access_codes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    codeHash: text("code_hash").notNull().unique(),
    codeHint: text("code_hint").notNull(),
    planId: text("plan_id").notNull().references(() => plans.id),
    durationDays: integer("duration_days").notNull(),
    maxRedemptions: integer("max_redemptions").notNull(),
    redeemedCount: integer("redeemed_count").notNull().default(0),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    note: text("note"),
    createdBy: uuid("created_by").notNull().references(() => authUsers.id),
    createdAt: createdAt(),
  },
  (t) => [check("access_codes_redeemed_le_max", sql`${t.redeemedCount} <= ${t.maxRedemptions}`)],
).enableRLS(); // no policies: deny-all for anon/authenticated

export const codeRedemptions = pgTable(
  "code_redemptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accessCodeId: uuid("access_code_id").notNull().references(() => accessCodes.id, { onDelete: "cascade" }),
    workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull().references(() => authUsers.id, { onDelete: "cascade" }),
    redeemedAt: timestamp("redeemed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("code_redemptions_code_workspace_uq").on(t.accessCodeId, t.workspaceId),
    index("code_redemptions_workspace_idx").on(t.workspaceId),
    index("code_redemptions_user_idx").on(t.userId),
    pgPolicy("redemptions_select_owner_admin", {
      for: "select",
      to: authenticatedRole,
      using: sql`app.has_role(${t.workspaceId}, array['owner','admin'])`,
    }),
  ],
);
