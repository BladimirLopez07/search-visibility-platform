import { redirect } from "next/navigation";
import { cache } from "react";
import { createSupabaseServerClient } from "./supabase";

export type Session = { userId: string; email: string | null; aal: "aal1" | "aal2" };

export function toSession(claims: Record<string, unknown> | null | undefined): Session | null {
  if (!claims || typeof claims.sub !== "string") return null;
  return {
    userId: claims.sub,
    email: typeof claims.email === "string" ? claims.email : null,
    aal: claims.aal === "aal2" ? "aal2" : "aal1",
  };
}

/** Verified session for this request (getClaims verifies the JWT), or null. */
export const getSession = cache(async (): Promise<Session | null> => {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getClaims();
  return toSession(data?.claims as Record<string, unknown> | undefined);
});

export async function requireSession(): Promise<Session> {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  return session;
}
