"use server";
import { DomainError } from "@svp/core";
import { consumeRateLimit, redeemAccessCode } from "@svp/db";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/server/db";
import { requireSession } from "@/server/session";
import { getCurrentWorkspace } from "@/server/workspace";
import { capitalize, formatDate } from "@/lib/format";
import { redeemErrorMessage } from "./messages";

export type RedeemState = { status: "idle" | "ok" | "error"; message?: string };
const codeSchema = z.string().trim().min(8).max(64);

export async function redeemCodeAction(_prev: RedeemState, formData: FormData): Promise<RedeemState> {
  const session = await requireSession();
  const workspace = await getCurrentWorkspace(session);
  if (!workspace) return { status: "error", message: "Create a workspace first." };
  const parsed = codeSchema.safeParse(formData.get("code"));
  if (!parsed.success) return { status: "error", message: redeemErrorMessage("invalid_code") };

  const limit = await consumeRateLimit(getDb(), { key: `redeem:user:${session.userId}`, limit: 10, windowSeconds: 3600 });
  if (!limit.allowed) return { status: "error", message: "Too many attempts. Try again in an hour." };

  try {
    const res = await redeemAccessCode(getDb(), { userId: session.userId, workspaceId: workspace.id, code: parsed.data });
    revalidatePath("/app", "layout");
    return { status: "ok", message: `Code applied: ${capitalize(res.planId)} plan active until ${formatDate(res.endsAt)}.` };
  } catch (e) {
    if (e instanceof DomainError) return { status: "error", message: redeemErrorMessage(e.code) };
    throw e;
  }
}
