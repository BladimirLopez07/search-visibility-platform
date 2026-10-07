"use server";
import { DomainError } from "@svp/core";
import { createWorkspace } from "@svp/db";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/server/db";
import { requireSession } from "@/server/session";
import { getCurrentWorkspace } from "@/server/workspace";

export type OnboardingState = { error?: string };
const nameSchema = z.string().trim().min(1, "Enter a name.").max(80, "Use 80 characters or fewer.");

export async function createWorkspaceAction(_prev: OnboardingState, formData: FormData): Promise<OnboardingState> {
  const session = await requireSession();
  if (await getCurrentWorkspace(session)) redirect("/app");
  const parsed = nameSchema.safeParse(formData.get("name"));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Enter a name." };
  try {
    await createWorkspace(getDb(), { userId: session.userId, name: parsed.data });
  } catch (e) {
    if (e instanceof DomainError) return { error: e.message };
    throw e;
  }
  redirect("/app");
}
