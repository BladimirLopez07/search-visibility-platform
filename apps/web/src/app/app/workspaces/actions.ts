"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireSession } from "@/server/session";
import { listMyWorkspaces, rememberWorkspace } from "@/server/workspace";

export async function switchWorkspaceAction(formData: FormData): Promise<void> {
  const session = await requireSession();
  const id = z.uuid().safeParse(formData.get("workspaceId"));
  if (id.success && (await listMyWorkspaces(session)).some((w) => w.id === id.data)) await rememberWorkspace(id.data);
  redirect("/app");
}
