"use client";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { CodeInput } from "@/components/ui/code-input";
import { Field } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/form-message";
import { sendCode, signInWithGoogle, verifyCode, type SignInState } from "./actions";

export function SignInForm({ next, googleEnabled }: { next: string; googleEnabled: boolean }) {
  const [sendState, sendAction, sending] = useActionState<SignInState, FormData>(sendCode, { step: "email" });
  const [verifyState, verifyAction, verifying] = useActionState<SignInState, FormData>(verifyCode, { step: "code" });
  const email = verifyState.email ?? sendState.email;
  const onCodeStep = sendState.step === "code" && verifyState.step !== "email";

  if (onCodeStep && email) {
    return (
      <div className="flex flex-col gap-5">
        <FormMessage tone="info">{sendState.info}</FormMessage>
        <form action={verifyAction} className="flex flex-col gap-5">
          <input type="hidden" name="email" value={email} />
          <input type="hidden" name="next" value={next} />
          <div className="flex flex-col gap-2">
            <span aria-hidden className="text-[13px] font-medium">Sign-in code</span>
            <CodeInput name="token" label="6-digit sign-in code" focusOnMount />
          </div>
          <FormMessage>{verifyState.error}</FormMessage>
          <Button type="submit" size="lg" disabled={verifying} className="w-full">{verifying ? "Checking…" : "Sign in"}</Button>
        </form>
        <form action={sendAction} className="flex items-center justify-between gap-3 border-t border-rule pt-4 text-sm text-muted">
          <input type="hidden" name="email" value={email} />
          <span>Didn&apos;t get it?</span>
          <Button type="submit" intent="ghost" size="sm" disabled={sending} className="text-accent hover:text-accent-hover">Send a new code</Button>
        </form>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <form action={sendAction} className="flex flex-col gap-4">
        <Field id="email" name="email" type="email" label="Work email" placeholder="you@agency.com" autoComplete="email" required defaultValue={email} error={sendState.error} />
        <Button type="submit" size="lg" disabled={sending} className="w-full">{sending ? "Sending…" : "Email me a code"}</Button>
      </form>
      {googleEnabled && (
        <form action={signInWithGoogle} className="flex flex-col gap-4">
          <div className="flex items-center gap-3 text-xs text-muted" aria-hidden>
            <span className="h-px flex-1 bg-rule" />or<span className="h-px flex-1 bg-rule" />
          </div>
          <input type="hidden" name="next" value={next} />
          <Button type="submit" intent="secondary" size="lg" className="w-full">Continue with Google</Button>
        </form>
      )}
    </div>
  );
}
