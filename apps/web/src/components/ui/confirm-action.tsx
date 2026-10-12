"use client";
import { AlertDialog } from "@base-ui/react/alert-dialog";
import { useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { Button, buttonVariants } from "./button";

export type ConfirmResult = { error?: string };

/**
 * For irreversible actions: asks first, names the object, reports the result.
 * `action` is usually a server action bound to an ID; bound IDs are client-visible, so the action re-checks everything.
 */
export function ConfirmAction({
  trigger,
  triggerLabel,
  title,
  description,
  confirmLabel,
  action,
  successMessage,
  onSuccess,
}: {
  trigger: string;
  triggerLabel?: string;
  title: ReactNode;
  description: ReactNode;
  confirmLabel: string;
  action: () => Promise<ConfirmResult>;
  successMessage: string;
  onSuccess?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  function confirm() {
    startTransition(async () => {
      const result = await action();
      if (result.error) {
        toast.error(result.error);
        return;
      }
      setOpen(false);
      toast.success(successMessage);
      onSuccess?.();
    });
  }

  return (
    <AlertDialog.Root open={open} onOpenChange={setOpen}>
      <AlertDialog.Trigger className={cn(buttonVariants({ intent: "secondary", size: "sm" }))} aria-label={triggerLabel}>
        {trigger}
      </AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="fixed inset-0 bg-ink/30 transition-opacity duration-200 ease-[var(--ease-out-expo)] data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <AlertDialog.Popup className="fixed top-1/2 left-1/2 flex w-[min(28rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col rounded-md border border-rule bg-surface shadow-[0_12px_40px_-12px_oklch(0.235_0.02_255/0.35)] transition-[opacity,transform] duration-200 ease-[var(--ease-out-expo)] data-[ending-style]:opacity-0 data-[starting-style]:translate-y-[calc(-50%+6px)] data-[starting-style]:opacity-0">
          <div className="flex flex-col gap-1.5 px-6 pt-6 pb-4">
            <AlertDialog.Title className="text-lg font-semibold">{title}</AlertDialog.Title>
            <AlertDialog.Description className="text-sm text-muted">{description}</AlertDialog.Description>
          </div>
          <div className="flex justify-end gap-2 border-t border-rule px-6 py-4">
            <AlertDialog.Close className={cn(buttonVariants({ intent: "secondary" }))}>Cancel</AlertDialog.Close>
            <Button intent="danger" disabled={pending} onClick={confirm}>{pending ? "Working…" : confirmLabel}</Button>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
