"use client";
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, inputClass } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/form-message";
import { OneTimeSecretDialog } from "@/components/ui/one-time-secret-dialog";
import { createCodeAction, type CreateCodeState } from "./actions";

export function CreateCodeForm() {
  const [state, action, pending] = useActionState<CreateCodeState, FormData>(createCodeAction, { status: "idle" });
  // Open while the newest code hasn't been dismissed; every created code is unique.
  const [dismissed, setDismissed] = useState<string | null>(null);
  const open = state.status === "created" && state.code !== dismissed;

  return (
    <>
      <form action={action} className="grid gap-x-5 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="planId" className="text-[13px] font-medium">Plan</label>
          <select id="planId" name="planId" defaultValue="pro" className={inputClass}>
            <option value="starter">Starter</option>
            <option value="pro">Pro</option>
            <option value="agency">Agency</option>
          </select>
        </div>
        <Field id="durationDays" name="durationDays" type="number" label="Duration (days)" defaultValue={90} min={1} max={3650} required />
        <Field id="maxRedemptions" name="maxRedemptions" type="number" label="Max redemptions" defaultValue={1} min={1} max={10000} required />
        <Field id="expiresOn" name="expiresOn" type="date" label="Code expires on (optional)" />
        <div className="sm:col-span-2 lg:col-span-4">
          <Field id="note" name="note" label="Note (who it's for)" placeholder="e.g. Jordan at Northwind, beta round 1" maxLength={200} />
        </div>
        <div className="flex flex-wrap items-center gap-3 border-t border-rule pt-4 sm:col-span-2 lg:col-span-4">
          <Button type="submit" disabled={pending}>{pending ? "Creating…" : "Create code"}</Button>
          <FormMessage>{state.status === "error" ? state.message : undefined}</FormMessage>
        </div>
      </form>

      <OneTimeSecretDialog
        open={open}
        onDismiss={() => setDismissed(state.code ?? null)}
        title="Access code created"
        description="Copy it now. For security, it won't be shown again."
        value={state.code ?? ""}
        testId="new-code"
        copiedMessage="Code copied"
      />
    </>
  );
}
