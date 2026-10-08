"use server";
import { consumeRateLimit } from "@svp/db";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/server/db";
import { googleAuthEnabled } from "@/server/env";
import { clientIpHash } from "@/server/request";
import { createSupabaseServerClient } from "@/server/supabase";
import { safeNext } from "@/lib/safe-next";
import { headers } from "next/headers";

export type SignInState = { step: "email" | "code"; email?: string; error?: string; info?: string };

const emailSchema = z.email().max(254);
const codeSchema = z.string().regex(/^\d{6}$/);
const FIFTEEN_MIN = 900;

export async function sendCode(_prev: SignInState, formData: FormData): Promise<SignInState> {
  const parsed = emailSchema.safeParse(String(formData.get("email") ?? "").trim().toLowerCase());
  if (!parsed.success) return { step: "email", error: "Enter a valid email address." };
  const email = parsed.data;

  const db = getDb();
  const ip = await clientIpHash();
  const [byEmail, byIp] = await Promise.all([
    consumeRateLimit(db, { key: `otp-send:email:${email}`, limit: 5, windowSeconds: FIFTEEN_MIN }),
    consumeRateLimit(db, { key: `otp-send:ip:${ip}`, limit: 20, windowSeconds: FIFTEEN_MIN }),
  ]);
  if (!byEmail.allowed || !byIp.allowed) return { step: "email", email, error: "Too many attempts. Try again in 15 minutes." };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
  if (error) return { step: "email", email, error: "We couldn't send the code. Try again in a minute." };
  return { step: "code", email, info: `We sent a 6-digit code to ${email}.` };
}

export async function verifyCode(_prev: SignInState, formData: FormData): Promise<SignInState> {
  const email = emailSchema.safeParse(String(formData.get("email") ?? "").trim().toLowerCase());
  const token = codeSchema.safeParse(String(formData.get("token") ?? ""));
  if (!email.success) return { step: "email", error: "Enter your email again." };
  if (!token.success) return { step: "code", email: email.data, error: "Enter the 6-digit code." };

  const limit = await consumeRateLimit(getDb(), { key: `otp-verify:email:${email.data}`, limit: 10, windowSeconds: FIFTEEN_MIN });
  if (!limit.allowed) return { step: "code", email: email.data, error: "Too many attempts. Request a new code in 15 minutes." };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.verifyOtp({ email: email.data, token: token.data, type: "email" });
  if (error) return { step: "code", email: email.data, error: "That code is incorrect or has expired." };
  redirect(safeNext(String(formData.get("next") ?? "")));
}

export async function signInWithGoogle(formData: FormData): Promise<void> {
  if (!googleAuthEnabled()) redirect("/sign-in");
  const origin = (await headers()).get("origin") ?? "http://localhost:3000";
  const next = safeNext(String(formData.get("next") ?? ""));
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${origin}/auth/callback?next=${encodeURIComponent(next)}` },
  });
  if (error || !data.url) redirect("/sign-in?error=google");
  redirect(data.url);
}
