import { sql } from "drizzle-orm";
import { index, pgPolicy, pgTable, primaryKey, text, timestamp, uuid, type AnyPgColumn } from "drizzle-orm/pg-core";
import { authenticatedRole, authUsers } from "drizzle-orm/supabase";
import { workspaceRole } from "./enums";

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const ownerOrAdmin = (col: AnyPgColumn) => sql`app.has_role(${col}, array['owner','admin'])`;

export const profiles = pgTable(
  "profiles",
  {
    userId: uuid("user_id").primaryKey().references(() => authUsers.id, { onDelete: "cascade" }),
    fullName: text("full_name"),
    avatarUrl: text("avatar_url"),
    createdAt: createdAt(),
  },
  (t) => [
    pgPolicy("profiles_select_self_or_coworker", {
      for: "select",
      to: authenticatedRole,
      using: sql`${t.userId} = (select auth.uid()) or app.shares_workspace(${t.userId})`,
    }),
    pgPolicy("profiles_update_self", {
      for: "update",
      to: authenticatedRole,
      using: sql`${t.userId} = (select auth.uid())`,
      withCheck: sql`${t.userId} = (select auth.uid())`,
    }),
  ],
);

export const workspaces = pgTable(
  "workspaces",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    createdBy: uuid("created_by").notNull().references(() => authUsers.id),
    createdAt: createdAt(),
  },
  (t) => [
    pgPolicy("workspaces_select_member", { for: "select", to: authenticatedRole, using: sql`app.is_member(${t.id})` }),
    pgPolicy("workspaces_update_owner_admin", {
      for: "update",
      to: authenticatedRole,
      using: ownerOrAdmin(t.id),
      withCheck: ownerOrAdmin(t.id),
    }),
  ],
);

export const workspaceMembers = pgTable(
  "workspace_members",
  {
    workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull().references(() => authUsers.id, { onDelete: "cascade" }),
    role: workspaceRole("role").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.workspaceId, t.userId] }),
    index("workspace_members_user_idx").on(t.userId),
    pgPolicy("members_select_member", { for: "select", to: authenticatedRole, using: sql`app.is_member(${t.workspaceId})` }),
    pgPolicy("members_insert_owner_admin", { for: "insert", to: authenticatedRole, withCheck: ownerOrAdmin(t.workspaceId) }),
    pgPolicy("members_update_owner_admin", {
      for: "update",
      to: authenticatedRole,
      using: ownerOrAdmin(t.workspaceId),
      withCheck: ownerOrAdmin(t.workspaceId),
    }),
    pgPolicy("members_delete_owner_admin", { for: "delete", to: authenticatedRole, using: ownerOrAdmin(t.workspaceId) }),
  ],
);

export const invitations = pgTable(
  "invitations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    role: workspaceRole("role").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    invitedBy: uuid("invited_by").notNull().references(() => authUsers.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    pgPolicy("invitations_all_owner_admin", {
      for: "all",
      to: authenticatedRole,
      using: ownerOrAdmin(t.workspaceId),
      withCheck: ownerOrAdmin(t.workspaceId),
    }),
  ],
);

export const platformAdmins = pgTable(
  "platform_admins",
  {
    userId: uuid("user_id").primaryKey().references(() => authUsers.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [
    pgPolicy("platform_admins_select_self", { for: "select", to: authenticatedRole, using: sql`${t.userId} = (select auth.uid())` }),
  ],
);
