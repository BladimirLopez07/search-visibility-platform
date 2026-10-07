import { redirect } from "next/navigation";
import { requireSession } from "@/server/session";
import { getCurrentWorkspace } from "@/server/workspace";
import { OnboardingForm } from "./onboarding-form";

export default async function OnboardingPage() {
  const session = await requireSession();
  if (await getCurrentWorkspace(session)) redirect("/app");
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 px-4">
      <h1 className="text-2xl font-semibold">Name your workspace</h1>
      <p className="text-sm text-muted">Usually your agency or company name. You can change it later.</p>
      <OnboardingForm />
    </main>
  );
}
