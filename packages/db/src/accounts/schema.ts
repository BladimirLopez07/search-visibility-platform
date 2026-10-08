import { sql } from "drizzle-orm";
import { pgPolicy, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { authenticatedRole, authUsers } from "drizzle-orm/supabase";
import { createdAt } from "../columns";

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
