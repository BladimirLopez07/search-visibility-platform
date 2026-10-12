import { sql } from "drizzle-orm";
import { check, index, pgEnum, pgPolicy, pgTable, primaryKey, text, timestamp, uuid, type AnyPgColumn } from "drizzle-orm/pg-core";
import { authenticatedRole, authUsers } from "drizzle-orm/supabase";
import { createdAt } from "../columns";

export const workspaceRole = pgEnum("workspace_role", ["owner", "admin", "editor", "viewer"]);

const ownerOrAdmin = (col: AnyPgColumn) => sql`app.has_role(${col}, array['owner','admin'])`;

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
    // Read-only through the REST API: every write goes through @svp/db services on the server (explicit checks).
    pgPolicy("members_select_member", { for: "select", to: authenticatedRole, using: sql`app.is_member(${t.workspaceId})` }),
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
    index("invitations_workspace_idx").on(t.workspaceId),
    index("invitations_invited_by_idx").on(t.invitedBy),
    // Owners grant no ownership by invitation (no ownership transfer in v1).
    check("invitations_role_not_owner", sql`${t.role} <> 'owner'`),
    // Read-only through the REST API; created, revoked, and accepted by @svp/db services on the server.
    pgPolicy("invitations_select_owner_admin", { for: "select", to: authenticatedRole, using: ownerOrAdmin(t.workspaceId) }),
  ],
);
