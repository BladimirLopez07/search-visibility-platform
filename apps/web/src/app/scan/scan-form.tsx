"use client";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/form-message";
import { startPublicScanAction, type ScanFormState } from "./actions";
import { TurnstileWidget } from "./turnstile-widget";

/** `siteKey` is null for signed-in users (no Turnstile; limited by account). */
export function ScanForm({ siteKey }: { siteKey: string | null }) {
  const [state, action, pending] = useActionState<ScanFormState, FormData>(startPublicScanAction, {});
  return (
    <form action={action} className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex-1">
          <Field key={state.url} id="scan-url" name="url" label="Website address" placeholder="example.com" inputMode="url" autoComplete="url" defaultValue={state.url} required />
        </div>
        <Button type="submit" disabled={pending} size="lg" className="w-full sm:h-10 sm:w-auto sm:text-sm">{pending ? "Starting…" : "Scan site"}</Button>
      </div>
      {siteKey && <TurnstileWidget siteKey={siteKey} resetKey={state} />}
      <FormMessage>{state.message}</FormMessage>
    </form>
  );
}
