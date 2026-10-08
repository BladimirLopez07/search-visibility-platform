"use client";
import { AlertDialog } from "@base-ui/react/alert-dialog";
import { useTransition } from "react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { revokeCodeAction } from "./actions";

/** Revoking ends a tester's access and can't be undone, so it asks first and names the code. */
export function RevokeButton({ codeId, codeHint, note }: { codeId: string; codeHint: string; note: string | null }) {
  const [pending, startTransition] = useTransition();

  function revoke() {
    const formData = new FormData();
    formData.set("codeId", codeId);
    startTransition(async () => {
      await revokeCodeAction(formData);
      toast.success(`${codeHint} revoked`);
    });
  }

  return (
    <AlertDialog.Root>
      <AlertDialog.Trigger className={cn(buttonVariants({ intent: "secondary", size: "sm" }))} aria-label={`Revoke ${codeHint}`}>
        Revoke
      </AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="fixed inset-0 bg-ink/30 transition-opacity duration-200 ease-[var(--ease-out-expo)] data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <AlertDialog.Popup className="fixed top-1/2 left-1/2 flex w-[min(28rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col rounded-md border border-rule bg-surface shadow-[0_12px_40px_-12px_oklch(0.235_0.02_255/0.35)] transition-[opacity,transform] duration-200 ease-[var(--ease-out-expo)] data-[ending-style]:opacity-0 data-[starting-style]:translate-y-[calc(-50%+6px)] data-[starting-style]:opacity-0">
          <div className="flex flex-col gap-1.5 px-6 pt-6 pb-4">
            <AlertDialog.Title className="text-lg font-semibold">Revoke <span className="font-mono text-base">{codeHint}</span>?</AlertDialog.Title>
            <AlertDialog.Description className="text-sm text-muted">
              {note ? <>Issued for <span className="font-medium text-ink">{note}</span>. </> : null}
              Nobody can redeem it after this. Workspaces that already redeemed it keep their plan. This can&apos;t be undone.
            </AlertDialog.Description>
          </div>
          <div className="flex justify-end gap-2 border-t border-rule px-6 py-4">
            <AlertDialog.Close className={cn(buttonVariants({ intent: "secondary" }))}>Cancel</AlertDialog.Close>
            <Button intent="danger" disabled={pending} onClick={revoke}>{pending ? "Revoking…" : "Revoke code"}</Button>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
