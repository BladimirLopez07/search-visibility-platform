"use client";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { createWorkspaceAction, type OnboardingState } from "./actions";

export function OnboardingForm() {
  const [state, action, pending] = useActionState<OnboardingState, FormData>(createWorkspaceAction, {});
  return (
    <form action={action} className="flex flex-col gap-4">
      <Field id="name" name="name" label="Workspace name" placeholder="Northwind Digital" required maxLength={80} autoComplete="organization" error={state.error} />
      <Button type="submit" size="lg" disabled={pending} className="w-full">{pending ? "Creating…" : "Create workspace"}</Button>
    </form>
  );
}
