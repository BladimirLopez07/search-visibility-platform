import { asUser, listUserWorkspaces, type UserWorkspace } from "@svp/db";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getDb } from "./db";
import type { Session } from "./session";
import { COOKIE_OPTIONS } from "./supabase";

export type CurrentWorkspace = UserWorkspace;

const WORKSPACE_COOKIE = "svp_workspace";

/** The user's workspaces, oldest membership first. Read through RLS. */
export const listMyWorkspaces = cache(
  async (session: Session): Promise<UserWorkspace[]> =>
    asUser(getDb(), { sub: session.userId }, (tx) => listUserWorkspaces(tx, session.userId)),
);

/** The workspace picked in the switcher (cookie), re-checked against memberships on every request; otherwise the oldest. */
export const getCurrentWorkspace = cache(async (session: Session): Promise<CurrentWorkspace | null> => {
  const mine = await listMyWorkspaces(session);
  const chosen = (await cookies()).get(WORKSPACE_COOKIE)?.value;
  return mine.find((w) => w.id === chosen) ?? mine[0] ?? null;
});

/** Call only after checking the user belongs to `workspaceId`. */
export async function rememberWorkspace(workspaceId: string): Promise<void> {
  (await cookies()).set(WORKSPACE_COOKIE, workspaceId, { ...COOKIE_OPTIONS, maxAge: 60 * 60 * 24 * 365 });
}

/** For pages: Next renders a page in parallel with its layout, so the layout's guard is not enough on its own. */
export async function requireWorkspace(session: Session): Promise<CurrentWorkspace> {
  const workspace = await getCurrentWorkspace(session);
  if (!workspace) redirect("/onboarding");
  return workspace;
}
