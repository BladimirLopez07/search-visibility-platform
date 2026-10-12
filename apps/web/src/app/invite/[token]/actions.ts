"use server";
import { DomainError } from "@svp/core";
import { acceptInvitation, consumeRateLimit } from "@svp/db";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/server/db";
import { requireSession } from "@/server/session";
import { rememberWorkspace } from "@/server/workspace";
import { inviteErrorMessage } from "./messages";

export type AcceptState = { message?: string };

const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

export async function acceptInviteAction(_prev: AcceptState, formData: FormData): Promise<AcceptState> {
  const session = await requireSession();
  const token = tokenSchema.safeParse(formData.get("token"));
  if (!token.success || !session.email) return { message: inviteErrorMessage("invalid_invite") };
  const limit = await consumeRateLimit(getDb(), { key: `invite-accept:user:${session.userId}`, limit: 10, windowSeconds: 900 });
  if (!limit.allowed) return { message: "Too many attempts. Try again in 15 minutes." };
  let workspaceId: string;
  try {
    // The email comes from the verified session, so only the invited address can accept.
    ({ workspaceId } = await acceptInvitation(getDb(), { token: token.data, userId: session.userId, email: session.email }));
  } catch (e) {
    if (e instanceof DomainError) return { message: inviteErrorMessage(e.code) };
    throw e;
  }
  await rememberWorkspace(workspaceId);
  redirect("/app");
}
