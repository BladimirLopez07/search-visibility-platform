"use client";
import { Copy } from "lucide-react";
import { useActionState, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { CodeInput } from "@/components/ui/code-input";
import { FormMessage } from "@/components/ui/form-message";
import { confirmFactor, startEnrollment, verifyFactor, type EnrollState } from "./actions";

export function MfaPanel({ hasFactor, aal, next }: { hasFactor: boolean; aal: "aal1" | "aal2"; next: string }) {
  const [enroll, setEnroll] = useState<EnrollState>({ status: "idle" });
  const [starting, startTransition] = useTransition();

  if (hasFactor && aal === "aal2") return <p className="text-sm">Two-step verification is on and verified for this session.</p>;
  if (hasFactor) return <VerifyForm next={next} />;
  if (enroll.status === "enrolling") return <ConfirmForm key={enroll.factorId} enroll={enroll} next={next} onCancel={() => setEnroll({ status: "idle" })} />;

  return (
    <div className="flex flex-col items-start gap-4">
      <p className="max-w-[60ch] text-sm">Protect your account with an authenticator app (Google Authenticator, 1Password, Authy). You&apos;ll enter a code from the app when you sign in to sensitive areas.</p>
      <FormMessage>{enroll.message}</FormMessage>
      <Button disabled={starting} onClick={() => startTransition(async () => setEnroll(await startEnrollment()))}>
        {starting ? "Starting…" : "Set up authenticator app"}
      </Button>
    </div>
  );
}

function ConfirmForm({ enroll, next, onCancel }: { enroll: EnrollState; next: string; onCancel: () => void }) {
  const [state, action, pending] = useActionState(confirmFactor, enroll);
  const secret = enroll.secret ?? "";

  async function copy() {
    try {
      await navigator.clipboard.writeText(secret);
      toast.success("Key copied");
    } catch {
      toast.error("Copy failed. Select the key and copy it manually.");
    }
  }

  return (
    <form action={action} className="grid gap-6 md:grid-cols-[auto_1fr]">
      {/* eslint-disable-next-line @next/next/no-img-element -- data URL from Supabase, not an optimizable asset */}
      <img src={enroll.qrCode} alt="QR code for your authenticator app" width={176} height={176} className="rounded-md border border-rule bg-white p-2" />
      <div className="flex flex-col gap-4">
        <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-sm marker:text-muted">
          <li>Scan the QR code with your authenticator app.</li>
          <li>Enter the 6-digit code it shows.</li>
        </ol>
        <div className="flex flex-col gap-1.5">
          <span className="text-xs text-muted">Can&apos;t scan? Enter this key instead:</span>
          <div className="flex flex-wrap items-center gap-2">
            <code data-testid="totp-secret" className="rounded-sm border border-rule bg-sunken px-2 py-1 font-mono text-[13px] text-ink">
              {secret.match(/.{1,4}/g)?.map((group, i) => <span key={i} className="mr-1.5 last:mr-0">{group}</span>)}
            </code>
            <Button intent="secondary" size="sm" onClick={copy}><Copy aria-hidden className="size-3.5" strokeWidth={1.75} />Copy key</Button>
          </div>
        </div>
        <input type="hidden" name="factorId" value={enroll.factorId} />
        <input type="hidden" name="next" value={next} />
        <div className="flex flex-col gap-2">
          <span aria-hidden className="text-[13px] font-medium">Authenticator code</span>
          <CodeInput name="code" label="Authenticator code" />
        </div>
        <FormMessage>{state.message}</FormMessage>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={pending}>{pending ? "Checking…" : "Turn on"}</Button>
          <Button intent="ghost" onClick={onCancel} disabled={pending}>Cancel</Button>
        </div>
        <p className="text-xs text-muted">Keep your authenticator app backed up. If you lose it, you&apos;ll need to contact support to reset two-step verification.</p>
      </div>
    </form>
  );
}

function VerifyForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(verifyFactor, {});
  return (
    <form action={action} className="flex flex-col items-start gap-4">
      <p className="text-sm">Enter the code from your authenticator app to continue.</p>
      <input type="hidden" name="next" value={next} />
      <div className="flex flex-col gap-2">
        <span aria-hidden className="text-[13px] font-medium">Authenticator code</span>
        <CodeInput name="code" label="Authenticator code" focusOnMount />
      </div>
      <FormMessage>{state.message}</FormMessage>
      <Button type="submit" disabled={pending}>{pending ? "Checking…" : "Verify"}</Button>
    </form>
  );
}
