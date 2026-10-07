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
      <div className="flex flex-col gap-4">
        <FormMessage tone="info">{sendState.info}</FormMessage>
        <form action={verifyAction} className="flex flex-col gap-4">
          <input type="hidden" name="email" value={email} />
          <input type="hidden" name="next" value={next} />
          <CodeInput name="token" label="6-digit sign-in code" focusOnMount />
          <FormMessage>{verifyState.error}</FormMessage>
          <Button type="submit" disabled={verifying}>{verifying ? "Checking…" : "Sign in"}</Button>
        </form>
        <form action={sendAction}>
          <input type="hidden" name="email" value={email} />
          <Button type="submit" intent="ghost" size="sm" disabled={sending}>Send a new code</Button>
        </form>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <form action={sendAction} className="flex flex-col gap-4">
        <Field id="email" name="email" type="email" label="Work email" autoComplete="email" required defaultValue={email} error={sendState.error} />
        <Button type="submit" disabled={sending}>{sending ? "Sending…" : "Email me a code"}</Button>
      </form>
      {googleEnabled && (
        <form action={signInWithGoogle}>
          <input type="hidden" name="next" value={next} />
          <Button type="submit" intent="secondary" className="w-full">Continue with Google</Button>
        </form>
      )}
    </div>
  );
}
