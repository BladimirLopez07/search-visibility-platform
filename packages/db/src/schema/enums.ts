import { pgEnum } from "drizzle-orm/pg-core";

export const workspaceRole = pgEnum("workspace_role", ["owner", "admin", "editor", "viewer"]);
export const entitlementSource = pgEnum("entitlement_source", ["code", "manual", "stripe", "trial"]);
export const auditActorType = pgEnum("audit_actor_type", ["user", "system", "wordpress", "platform_admin"]);
export const addonType = pgEnum("addon_type", ["seat", "project"]);
