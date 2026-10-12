"use client";
import type { InviteRole } from "@svp/core";
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, inputClass } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/form-message";
import { OneTimeSecretDialog } from "@/components/ui/one-time-secret-dialog";
import { capitalize } from "@/lib/format";
import { inviteMemberAction, type InviteState } from "./actions";

/** `hint` explains what the plan and seats allow right now; `defaultRole` is the most useful role that still fits. */
export function InviteForm({ roles, defaultRole, hint }: { roles: readonly InviteRole[]; defaultRole: InviteRole; hint?: string }) {
  const [state, action, pending] = useActionState<InviteState, FormData>(inviteMemberAction, { status: "idle" });
  // Open while the newest link hasn't been dismissed; every link is unique.
  const [dismissed, setDismissed] = useState<string | null>(null);
  const open = state.status === "created" && state.link !== dismissed;
  // After an error, keep what was typed; after a created link, start fresh.
  const kept = state.status === "error" ? state : undefined;
  const keptRole = kept?.role && roles.includes(kept.role as InviteRole) ? kept.role : defaultRole;

  return (
    <>
      <form action={action} className="grid gap-x-5 gap-y-4 sm:grid-cols-[1fr_11rem_auto] sm:items-start">
        <Field key={kept?.email} id="invite-email" name="email" type="email" label="Email" placeholder="name@agency.com" autoComplete="off" defaultValue={kept?.email} required />
        <div className="flex flex-col gap-1.5">
          <label htmlFor="invite-role" className="text-[13px] font-medium">Role</label>
          <select key={keptRole} id="invite-role" name="role" defaultValue={keptRole} className={inputClass}>
            {roles.map((r) => (
              <option key={r} value={r}>{capitalize(r)}</option>
            ))}
          </select>
        </div>
        <Button type="submit" disabled={pending} className="sm:mt-[26px]">{pending ? "Creating…" : "Create invite link"}</Button>
        <div className="flex flex-col gap-1 sm:col-span-3">
          <FormMessage>{state.status === "error" ? state.message : undefined}</FormMessage>
          {hint && <p className="text-xs text-muted">{hint}</p>}
        </div>
      </form>
      <OneTimeSecretDialog
        open={open}
        onDismiss={() => setDismissed(state.link ?? null)}
        title="Invite link created"
        description="Send this link to the person you invited. It works once, only for that email address, for 7 days. For security, it won't be shown again."
        value={state.link ?? ""}
        testId="invite-link"
        copyLabel="Copy link"
        copiedMessage="Link copied"
      />
    </>
  );
}
