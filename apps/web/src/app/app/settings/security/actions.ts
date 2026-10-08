"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { safeNext } from "@/lib/safe-next";
import { requireSession } from "@/server/session";
import { createSupabaseServerClient } from "@/server/supabase";

export type EnrollState = { status: "idle" | "enrolling" | "error"; factorId?: string; qrCode?: string; secret?: string; message?: string };
const codeSchema = z.string().regex(/^\d{6}$/);

export async function startEnrollment(): Promise<EnrollState> {
  await requireSession();
  const supabase = await createSupabaseServerClient();
  const { data: factors } = await supabase.auth.mfa.listFactors();
  for (const f of factors?.all ?? []) {
    if (f.factor_type === "totp" && f.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: f.id });
  }
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: "Authenticator app" });
  if (error || !data) return { status: "error", message: "Couldn't start setup. Try again." };
  return { status: "enrolling", factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret };
}

export async function confirmFactor(_prev: EnrollState, formData: FormData): Promise<EnrollState> {
  await requireSession();
  const factorId = z.uuid().safeParse(formData.get("factorId"));
  const code = codeSchema.safeParse(formData.get("code"));
  if (!factorId.success) return { status: "error", message: "Start setup again." };
  if (!code.success) return { ..._prev, message: "Enter the 6-digit code from your app." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factorId.data, code: code.data });
  if (error) return { ..._prev, message: "That code didn't match. Check your app's time and try again." };
  redirect(safeNext(String(formData.get("next") ?? ""), "/app/settings/security"));
}

/** For users who already have a verified factor and need aal2 (e.g. platform admins). */
export async function verifyFactor(_prev: { message?: string }, formData: FormData): Promise<{ message?: string }> {
  await requireSession();
  const code = codeSchema.safeParse(formData.get("code"));
  if (!code.success) return { message: "Enter the 6-digit code from your app." };
  const supabase = await createSupabaseServerClient();
  const { data: factors } = await supabase.auth.mfa.listFactors();
  const factor = factors?.totp?.[0];
  if (!factor) return { message: "Set up an authenticator app first." };
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: code.data });
  if (error) return { message: "That code didn't match. Try again." };
  redirect(safeNext(String(formData.get("next") ?? "")));
}
