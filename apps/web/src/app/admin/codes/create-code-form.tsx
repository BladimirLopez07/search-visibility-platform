"use client";
import { Dialog } from "@base-ui/react/dialog";
import { useActionState, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/form-message";
import { createCodeAction, type CreateCodeState } from "./actions";

export function CreateCodeForm() {
  const [state, action, pending] = useActionState<CreateCodeState, FormData>(createCodeAction, { status: "idle" });
  // Open while the newest code hasn't been dismissed; every created code is unique.
  const [dismissed, setDismissed] = useState<string | null>(null);
  const open = state.status === "created" && state.code !== dismissed;

  async function copy() {
    try {
      await navigator.clipboard.writeText(state.code ?? "");
      toast.success("Code copied");
    } catch {
      toast.error("Copy failed. Select the code and copy it manually.");
    }
  }

  return (
    <>
      <form action={action} className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="planId" className="text-sm font-medium">Plan</label>
          <select id="planId" name="planId" defaultValue="pro" className="h-10 rounded-md border border-rule bg-surface px-3 text-sm">
            <option value="starter">Starter</option>
            <option value="pro">Pro</option>
            <option value="agency">Agency</option>
          </select>
        </div>
        <Field id="durationDays" name="durationDays" type="number" label="Duration (days)" defaultValue={90} min={1} max={3650} required />
        <Field id="maxRedemptions" name="maxRedemptions" type="number" label="Max redemptions" defaultValue={1} min={1} max={10000} required />
        <Field id="expiresOn" name="expiresOn" type="date" label="Code expires on (optional)" />
        <div className="sm:col-span-2">
          <Field id="note" name="note" label="Note (who it's for)" maxLength={200} />
        </div>
        <div className="flex items-center gap-3 sm:col-span-2">
          <Button type="submit" disabled={pending}>{pending ? "Creating…" : "Create code"}</Button>
          <FormMessage>{state.status === "error" ? state.message : undefined}</FormMessage>
        </div>
      </form>

      <Dialog.Root open={open} onOpenChange={(next) => { if (!next) setDismissed(state.code ?? null); }}>
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 bg-ink/40" />
          <Dialog.Popup className="fixed top-1/2 left-1/2 flex w-[min(28rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 rounded-lg bg-surface p-6 shadow-lg">
            <Dialog.Title className="text-lg font-semibold">Access code created</Dialog.Title>
            <Dialog.Description className="text-sm text-muted">Copy it now. For security, it won&apos;t be shown again.</Dialog.Description>
            <code data-testid="new-code" className="rounded-md bg-ground p-3 text-center font-mono text-sm break-all select-all">{state.code}</code>
            <div className="flex justify-end gap-2">
              <Button intent="secondary" onClick={copy}>Copy</Button>
              <Dialog.Close className="h-10 rounded-md bg-accent px-4 text-sm font-medium text-accent-ink">Done</Dialog.Close>
            </div>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
