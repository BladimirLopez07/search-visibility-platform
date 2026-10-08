import { asUser, schema } from "@svp/db";
import { asc, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getDb } from "./db";
import type { Session } from "./session";

export type CurrentWorkspace = { id: string; name: string; role: "owner" | "admin" | "editor" | "viewer" };

/** The user's first workspace (switcher comes later). Read through RLS. */
export const getCurrentWorkspace = cache(async (session: Session): Promise<CurrentWorkspace | null> => {
  const rows = await asUser(getDb(), { sub: session.userId }, (tx) =>
    tx
      .select({ id: schema.workspaces.id, name: schema.workspaces.name, role: schema.workspaceMembers.role })
      .from(schema.workspaceMembers)
      .innerJoin(schema.workspaces, eq(schema.workspaces.id, schema.workspaceMembers.workspaceId))
      .where(eq(schema.workspaceMembers.userId, session.userId))
      .orderBy(asc(schema.workspaceMembers.createdAt))
      .limit(1),
  );
  return rows[0] ?? null;
});

/** For pages: Next renders a page in parallel with its layout, so the layout's guard is not enough on its own. */
export async function requireWorkspace(session: Session): Promise<CurrentWorkspace> {
  const workspace = await getCurrentWorkspace(session);
  if (!workspace) redirect("/onboarding");
  return workspace;
}
