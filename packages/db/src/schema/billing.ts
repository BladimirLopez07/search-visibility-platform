import type { PlanFeatures, PlanLimits } from "@svp/core";
import { sql } from "drizzle-orm";
import { boolean, check, index, integer, jsonb, pgPolicy, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { anonRole, authenticatedRole, authUsers } from "drizzle-orm/supabase";
import { workspaces } from "./accounts";
import { addonType, entitlementSource } from "./enums";

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const plans = pgTable(
  "plans",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    rank: integer("rank").notNull(),
    isPublic: boolean("is_public").notNull().default(true),
    limits: jsonb("limits").$type<PlanLimits>().notNull(),
    features: jsonb("features").$type<PlanFeatures>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    pgPolicy("plans_select_authenticated", { for: "select", to: authenticatedRole, using: sql`true` }),
    pgPolicy("plans_select_public_anon", { for: "select", to: anonRole, using: sql`${t.isPublic}` }),
  ],
);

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

export const entitlements = pgTable(
  "entitlements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    planId: text("plan_id").notNull().references(() => plans.id),
    source: entitlementSource("source").notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    accessCodeId: uuid("access_code_id").references(() => accessCodes.id, { onDelete: "set null" }),
    stripeSubscriptionId: text("stripe_subscription_id"),
    createdBy: uuid("created_by"),
    createdAt: createdAt(),
  },
  (t) => [
    index("entitlements_workspace_idx").on(t.workspaceId),
    pgPolicy("entitlements_select_member", { for: "select", to: authenticatedRole, using: sql`app.is_member(${t.workspaceId})` }),
  ],
);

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
    pgPolicy("redemptions_select_owner_admin", {
      for: "select",
      to: authenticatedRole,
      using: sql`app.has_role(${t.workspaceId}, array['owner','admin'])`,
    }),
  ],
);

export const addons = pgTable(
  "addons",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    type: addonType("type").notNull(),
    quantity: integer("quantity").notNull(),
    source: entitlementSource("source").notNull(),
    createdAt: createdAt(),
  },
  (t) => [pgPolicy("addons_select_member", { for: "select", to: authenticatedRole, using: sql`app.is_member(${t.workspaceId})` })],
);
