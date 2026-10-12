"use client";
import { Dialog } from "@base-ui/react/dialog";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { Button, buttonVariants } from "./button";

/** Shows a secret (access code, invite link) exactly once, with a copy button. */
export function OneTimeSecretDialog({
  open,
  onDismiss,
  title,
  description,
  value,
  testId,
  copyLabel = "Copy",
  copiedMessage = "Copied",
}: {
  open: boolean;
  onDismiss: () => void;
  title: string;
  description: string;
  value: string;
  testId: string;
  copyLabel?: string;
  copiedMessage?: string;
}) {
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(copiedMessage);
    } catch {
      toast.error("Copy failed. Select the text and copy it manually.");
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={(next) => { if (!next) onDismiss(); }}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 bg-ink/30 transition-opacity duration-200 ease-[var(--ease-out-expo)] data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <Dialog.Popup className="fixed top-1/2 left-1/2 flex w-[min(30rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col rounded-md border border-rule bg-surface shadow-[0_12px_40px_-12px_oklch(0.235_0.02_255/0.35)] transition-[opacity,transform] duration-200 ease-[var(--ease-out-expo)] data-[ending-style]:opacity-0 data-[starting-style]:translate-y-[calc(-50%+6px)] data-[starting-style]:opacity-0">
          <div className="flex flex-col gap-1.5 border-b border-rule px-6 pt-6 pb-4">
            <Dialog.Title className="text-lg font-semibold">{title}</Dialog.Title>
            <Dialog.Description className="text-sm text-muted">{description}</Dialog.Description>
          </div>
          <div className="px-6 py-5">
            <code data-testid={testId} className="block rounded-md border border-dashed border-rule-strong bg-sunken px-3 py-4 text-center font-mono text-[13px] font-medium break-words select-all sm:text-[15px] sm:tracking-wide">
              {value}
            </code>
          </div>
          <div className="flex justify-end gap-2 border-t border-rule px-6 py-4">
            <Button intent="secondary" onClick={copy}><Copy aria-hidden className="size-4" strokeWidth={1.75} />{copyLabel}</Button>
            <Dialog.Close className={cn(buttonVariants())}>Done</Dialog.Close>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
