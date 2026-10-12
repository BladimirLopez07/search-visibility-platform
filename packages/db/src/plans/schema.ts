import type { PlanFeatures, PlanLimits } from "@svp/core";
import { sql } from "drizzle-orm";
import { boolean, index, integer, jsonb, pgEnum, pgPolicy, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { anonRole, authenticatedRole } from "drizzle-orm/supabase";
import { accessCodes } from "../access-codes/schema";
import { createdAt } from "../columns";
import { workspaces } from "../workspaces/schema";

export const entitlementSource = pgEnum("entitlement_source", ["code", "manual", "stripe", "trial"]);
export const addonType = pgEnum("addon_type", ["seat", "project"]);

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
    index("entitlements_access_code_idx").on(t.accessCodeId),
    pgPolicy("entitlements_select_member", { for: "select", to: authenticatedRole, using: sql`app.is_member(${t.workspaceId})` }),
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
  (t) => [index("addons_workspace_idx").on(t.workspaceId), pgPolicy("addons_select_member", { for: "select", to: authenticatedRole, using: sql`app.is_member(${t.workspaceId})` })],
);
