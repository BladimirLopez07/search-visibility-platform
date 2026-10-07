"use client";
import { useActionState, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { CodeInput } from "@/components/ui/code-input";
import { FormMessage } from "@/components/ui/form-message";
import { confirmFactor, startEnrollment, verifyFactor, type EnrollState } from "./actions";

export function MfaPanel({ hasFactor, aal, next }: { hasFactor: boolean; aal: "aal1" | "aal2"; next: string }) {
  const [enroll, setEnroll] = useState<EnrollState>({ status: "idle" });
  const [starting, startTransition] = useTransition();

  if (hasFactor && aal === "aal2") return <p className="text-sm">Two-step verification is on and verified for this session.</p>;
  if (hasFactor) return <VerifyForm next={next} />;
  if (enroll.status === "enrolling") return <ConfirmForm key={enroll.factorId} enroll={enroll} next={next} />;

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm">Protect your account with an authenticator app (Google Authenticator, 1Password, Authy).</p>
      <FormMessage>{enroll.message}</FormMessage>
      <Button className="w-fit" disabled={starting} onClick={() => startTransition(async () => setEnroll(await startEnrollment()))}>
        Set up authenticator app
      </Button>
    </div>
  );
}

function ConfirmForm({ enroll, next }: { enroll: EnrollState; next: string }) {
  const [state, action, pending] = useActionState(confirmFactor, enroll);
  return (
    <form action={action} className="flex flex-col gap-4">
      <p className="text-sm">Scan this QR code with your authenticator app, then enter the 6-digit code it shows.</p>
      {/* eslint-disable-next-line @next/next/no-img-element -- data URL from Supabase, not an optimizable asset */}
      <img src={enroll.qrCode} alt="QR code for your authenticator app" width={180} height={180} className="rounded-md border border-rule bg-white p-2" />
      <p className="text-xs text-muted">Can&apos;t scan? Enter this key: <code data-testid="totp-secret" className="font-mono">{enroll.secret}</code></p>
      <input type="hidden" name="factorId" value={enroll.factorId} />
      <input type="hidden" name="next" value={next} />
      <CodeInput name="code" label="Authenticator code" />
      <FormMessage>{state.message}</FormMessage>
      <Button type="submit" disabled={pending} className="w-fit">Turn on</Button>
    </form>
  );
}

function VerifyForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(verifyFactor, {});
  return (
    <form action={action} className="flex flex-col gap-3">
      <p className="text-sm">Enter the code from your authenticator app to continue.</p>
      <input type="hidden" name="next" value={next} />
      <CodeInput name="code" label="Authenticator code" focusOnMount />
      <FormMessage>{state.message}</FormMessage>
      <Button type="submit" disabled={pending} className="w-fit">Verify</Button>
    </form>
  );
}
