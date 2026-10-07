import { isPlatformAdmin } from "@svp/db";
import { notFound, redirect } from "next/navigation";
import { getDb } from "./db";
import { getSession, type Session } from "./session";

export type AdminAccess = "ok" | "sign_in" | "not_found" | "needs_mfa";

export function adminAccess(session: Session | null, isAdmin: boolean): AdminAccess {
  if (!session) return "sign_in";
  if (!isAdmin) return "not_found";
  return session.aal === "aal2" ? "ok" : "needs_mfa";
}

/** Use in every admin page AND every admin server action. */
export async function requirePlatformAdmin(next = "/admin/codes"): Promise<Session> {
  const session = await getSession();
  const access = adminAccess(session, session ? await isPlatformAdmin(getDb(), session.userId) : false);
  if (access === "sign_in") redirect(`/sign-in?next=${encodeURIComponent(next)}`);
  if (access === "not_found") notFound();
  if (access === "needs_mfa") redirect(`/app/settings/security?next=${encodeURIComponent(next)}`);
  return session!;
}
