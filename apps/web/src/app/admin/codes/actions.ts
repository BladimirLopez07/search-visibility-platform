"use server";
import { DomainError } from "@svp/core";
import { createAccessCode, revokeAccessCode } from "@svp/db";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePlatformAdmin } from "@/server/admin";
import { getDb } from "@/server/db";

export type CreateCodeState = { status: "idle" | "created" | "error"; code?: string; message?: string };

const createSchema = z.object({
  planId: z.enum(["starter", "pro", "agency"]),
  durationDays: z.coerce.number().int().min(1).max(3650),
  maxRedemptions: z.coerce.number().int().min(1).max(10_000),
  expiresOn: z.union([z.literal(""), z.iso.date()]),
  note: z.string().trim().max(200),
});

export async function createCodeAction(_prev: CreateCodeState, formData: FormData): Promise<CreateCodeState> {
  const admin = await requirePlatformAdmin();
  const parsed = createSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", message: "Check the fields and try again." };
  const { planId, durationDays, maxRedemptions, expiresOn, note } = parsed.data;
  try {
    const { code } = await createAccessCode(getDb(), {
      adminUserId: admin.userId,
      planId,
      durationDays,
      maxRedemptions,
      expiresAt: expiresOn ? new Date(`${expiresOn}T23:59:59Z`) : null,
      note: note || undefined,
    });
    revalidatePath("/admin/codes");
    return { status: "created", code };
  } catch (e) {
    if (e instanceof DomainError) return { status: "error", message: e.message };
    throw e;
  }
}

/** Bound to a code ID in the page; the ID is client-visible, so it is validated and the admin re-checked. */
export async function revokeCodeAction(codeId: string): Promise<{ error?: string }> {
  const admin = await requirePlatformAdmin();
  const id = z.uuid().safeParse(codeId);
  if (!id.success) return { error: "That code no longer exists." };
  try {
    await revokeAccessCode(getDb(), { adminUserId: admin.userId, codeId: id.data });
  } catch (e) {
    if (e instanceof DomainError) return { error: "That code no longer exists." };
    throw e;
  }
  revalidatePath("/admin/codes");
  return {};
}
