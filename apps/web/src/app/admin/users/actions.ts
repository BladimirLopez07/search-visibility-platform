"use server";
import { findUserByEmail, recordMfaReset } from "@svp/db";
import { z } from "zod";
import { requirePlatformAdmin } from "@/server/admin";
import { getDb } from "@/server/db";
import { createSupabaseAdminClient } from "@/server/supabase-admin";

export type FoundUser = { id: string; email: string; factorCount: number };
export type FindUserState = { user?: FoundUser; message?: string };

// A server action (POST), not a GET search, so the email never lands in URLs or request logs.
export async function findUserAction(_prev: FindUserState, formData: FormData): Promise<FindUserState> {
  await requirePlatformAdmin("/admin/users");
  const email = z.email().safeParse(String(formData.get("email") ?? "").trim().toLowerCase());
  if (!email.success) return { message: "Enter a valid email address." };
  const user = await findUserByEmail(getDb(), email.data);
  if (!user) return { message: "No account uses that email." };
  const { data, error } = await createSupabaseAdminClient().auth.admin.mfa.listFactors({ userId: user.id });
  if (error) return { message: "Couldn't load this person's two-step verification. Try again." };
  return { user: { ...user, factorCount: data.factors.length } };
}

/** Bound to a user ID on the client; validated and the admin re-checked here. */
export async function resetMfaAction(userId: string): Promise<{ error?: string }> {
  const admin = await requirePlatformAdmin("/admin/users");
  const id = z.uuid().safeParse(userId);
  if (!id.success) return { error: "That account no longer exists." };
  if (id.data === admin.userId) return { error: "Change your own two-step verification in Security settings." };
  const mfa = createSupabaseAdminClient().auth.admin.mfa;
  const { data, error } = await mfa.listFactors({ userId: id.data });
  if (error) return { error: "Couldn't reach the authentication service. Try again." };
  for (const factor of data.factors) {
    const res = await mfa.deleteFactor({ id: factor.id, userId: id.data });
    if (res.error) return { error: "Couldn't remove every authenticator app. Try again." };
  }
  await recordMfaReset(getDb(), { adminUserId: admin.userId, userId: id.data, factorCount: data.factors.length });
  return {};
}
