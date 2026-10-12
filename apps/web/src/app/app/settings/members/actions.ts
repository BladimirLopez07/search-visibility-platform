"use server";
import { DomainError } from "@svp/core";
import { changeMemberRole, consumeRateLimit, createInvitation, removeMember, revokeInvitation } from "@svp/db";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/server/db";
import { appOrigin } from "@/server/request";
import { requireSession } from "@/server/session";
import { requireWorkspace } from "@/server/workspace";
import { memberErrorMessage } from "./messages";

const PATH = "/app/settings/members";
const roleSchema = z.enum(["admin", "editor", "viewer"]);

/** The current workspace comes from the session and cookie, never from form data. Services check the role. */
async function context() {
  const session = await requireSession();
  const workspace = await requireWorkspace(session);
  return { session, workspace };
}

function domainMessage(e: unknown): string {
  if (e instanceof DomainError) return memberErrorMessage(e.code);
  throw e;
}

/** `email` and `role` echo the submitted values on error so the fields keep them (React resets forms after an action). */
export type InviteState = { status: "idle" | "created" | "error"; link?: string; message?: string; email?: string; role?: string };

export async function inviteMemberAction(_prev: InviteState, formData: FormData): Promise<InviteState> {
  const { session, workspace } = await context();
  const submitted = String(formData.get("email") ?? "").trim().slice(0, 254);
  const role = roleSchema.safeParse(formData.get("role")).data;
  const parsed = z
    .object({ email: z.email().max(254), role: roleSchema })
    .safeParse({ email: submitted.toLowerCase(), role: formData.get("role") });
  if (!parsed.success) return { status: "error", message: "Enter a valid email address and choose a role.", email: submitted, role };
  const limit = await consumeRateLimit(getDb(), { key: `invite:user:${session.userId}`, limit: 20, windowSeconds: 3600 });
  if (!limit.allowed) return { status: "error", message: "Too many invites. Try again in an hour.", email: submitted, role };
  try {
    const { token } = await createInvitation(getDb(), { actorUserId: session.userId, workspaceId: workspace.id, ...parsed.data });
    revalidatePath(PATH);
    return { status: "created", link: `${await appOrigin()}/invite/${token}` };
  } catch (e) {
    return { status: "error", message: domainMessage(e), email: submitted, role };
  }
}

export type RoleState = { status: "idle" | "saved" | "error"; message?: string };

export async function changeRoleAction(_prev: RoleState, formData: FormData): Promise<RoleState> {
  const { session, workspace } = await context();
  const parsed = z.object({ userId: z.uuid(), role: roleSchema }).safeParse({ userId: formData.get("userId"), role: formData.get("role") });
  if (!parsed.success) return { status: "error", message: memberErrorMessage("invalid_role") };
  try {
    await changeMemberRole(getDb(), { actorUserId: session.userId, workspaceId: workspace.id, ...parsed.data });
  } catch (e) {
    return { status: "error", message: domainMessage(e) };
  }
  revalidatePath(PATH);
  return { status: "saved", message: "Role updated." };
}

/** Bound to a user ID in the page. The ID is client-visible, so the service re-checks role and membership. */
export async function removeMemberAction(userId: string): Promise<{ error?: string }> {
  const { session, workspace } = await context();
  const id = z.uuid().safeParse(userId);
  if (!id.success) return { error: memberErrorMessage("not_found") };
  try {
    await removeMember(getDb(), { actorUserId: session.userId, workspaceId: workspace.id, userId: id.data });
  } catch (e) {
    return { error: domainMessage(e) };
  }
  revalidatePath(PATH);
  return {};
}

export async function revokeInvitationAction(invitationId: string): Promise<{ error?: string }> {
  const { session, workspace } = await context();
  const id = z.uuid().safeParse(invitationId);
  if (!id.success) return { error: memberErrorMessage("not_found") };
  try {
    await revokeInvitation(getDb(), { actorUserId: session.userId, workspaceId: workspace.id, invitationId: id.data });
  } catch (e) {
    return { error: domainMessage(e) };
  }
  revalidatePath(PATH);
  return {};
}
