"use client";
import { Dialog } from "@base-ui/react/dialog";
import { Copy } from "lucide-react";
import { useActionState, useState } from "react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field, inputClass } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/form-message";
import { cn } from "@/lib/cn";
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

      <Dialog.Root open={open} onOpenChange={(next) => { if (!next) setDismissed(state.code ?? null); }}>
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 bg-ink/30 transition-opacity duration-200 ease-[var(--ease-out-expo)] data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
          <Dialog.Popup className="fixed top-1/2 left-1/2 flex w-[min(30rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col rounded-md border border-rule bg-surface shadow-[0_12px_40px_-12px_oklch(0.235_0.02_255/0.35)] transition-[opacity,transform] duration-200 ease-[var(--ease-out-expo)] data-[ending-style]:opacity-0 data-[starting-style]:translate-y-[calc(-50%+6px)] data-[starting-style]:opacity-0">
            <div className="flex flex-col gap-1.5 border-b border-rule px-6 pt-6 pb-4">
              <Dialog.Title className="text-lg font-semibold">Access code created</Dialog.Title>
              <Dialog.Description className="text-sm text-muted">Copy it now. For security, it won&apos;t be shown again.</Dialog.Description>
            </div>
            <div className="px-6 py-5">
              <code data-testid="new-code" className="block rounded-md border border-dashed border-rule-strong bg-sunken px-3 py-4 text-center font-mono text-[13px] font-medium break-words select-all sm:text-[15px] sm:tracking-wide">{state.code}</code>
            </div>
            <div className="flex justify-end gap-2 border-t border-rule px-6 py-4">
              <Button intent="secondary" onClick={copy}><Copy aria-hidden className="size-4" strokeWidth={1.75} />Copy</Button>
              <Dialog.Close className={cn(buttonVariants())}>Done</Dialog.Close>
            </div>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
