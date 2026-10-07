"use client";
import { useActionState, useEffect } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { redeemCodeAction, type RedeemState } from "./actions";

export function RedeemForm() {
  const [state, action, pending] = useActionState<RedeemState, FormData>(redeemCodeAction, { status: "idle" });
  useEffect(() => {
    if (state.status === "ok" && state.message) toast.success(state.message);
  }, [state]);
  return (
    <form action={action} className="flex flex-col gap-3 sm:flex-row sm:items-start">
      <div className="flex-1">
        <Field id="code" name="code" label="Access code" placeholder="SVP-XXXX-XXXX-…" autoComplete="off" spellCheck={false} required className="font-mono uppercase placeholder:font-sans placeholder:normal-case" error={state.status === "error" ? state.message : undefined} />
      </div>
      <Button type="submit" disabled={pending} className="sm:mt-[26px]">{pending ? "Applying…" : "Apply code"}</Button>
    </form>
  );
}
