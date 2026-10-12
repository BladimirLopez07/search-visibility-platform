"use client";
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmAction } from "@/components/ui/confirm-action";
import { Field } from "@/components/ui/field";
import { StatusTag } from "@/components/ui/status-tag";
import { findUserAction, resetMfaAction, type FindUserState } from "./actions";

export function FindUserForm() {
  const [state, action, pending] = useActionState<FindUserState, FormData>(findUserAction, {});
  const [resetIds, setResetIds] = useState<string[]>([]);
  const user = state.user;
  const factorCount = user && resetIds.includes(user.id) ? 0 : (user?.factorCount ?? 0);

  return (
    <div className="flex flex-col gap-5">
      <form action={action} className="flex flex-col gap-3 sm:flex-row sm:items-start">
        <div className="flex-1">
          <Field key={state.email} id="lookup-email" name="email" type="email" label="Email" autoComplete="off" defaultValue={state.email} required error={state.message} />
        </div>
        <Button type="submit" disabled={pending} className="sm:mt-[26px]">{pending ? "Looking up…" : "Find person"}</Button>
      </form>
      {user && (
        // A ruled section of the sheet (edge to edge), not a card inside it.
        <div className="-mx-5 -mb-5 flex flex-wrap items-center justify-between gap-3 border-t border-rule px-5 py-4">
          <div className="flex min-w-0 flex-col">
            <span className="font-medium [overflow-wrap:anywhere]">{user.email}</span>
            <span className="text-sm text-muted tabular-nums">
              {factorCount} authenticator {factorCount === 1 ? "app" : "apps"}
            </span>
          </div>
          {factorCount > 0 ? (
            <ConfirmAction
              trigger="Reset"
              triggerLabel={`Reset two-step verification for ${user.email}`}
              title={`Reset two-step verification for ${user.email}?`}
              description="Only do this after confirming who they are another way, such as a call. Their authenticator apps are removed; they sign in with an email code and can set up a new one. This is recorded in the audit log."
              confirmLabel="Reset two-step verification"
              action={resetMfaAction.bind(null, user.id)}
              successMessage="Two-step verification reset"
              onSuccess={() => setResetIds((ids) => [...ids, user.id])}
            />
          ) : (
            <StatusTag tone="neutral">Off</StatusTag>
          )}
        </div>
      )}
    </div>
  );
}
