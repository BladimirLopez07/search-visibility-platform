import { redirect } from "next/navigation";
import { EntrySheet } from "@/components/shell/entry-sheet";
import { requireSession } from "@/server/session";
import { getCurrentWorkspace } from "@/server/workspace";
import { OnboardingForm } from "./onboarding-form";

export default async function OnboardingPage() {
  const session = await requireSession();
  if (await getCurrentWorkspace(session)) redirect("/app");
  return (
    <EntrySheet
      title="Name your workspace"
      lede="Usually your agency or company name. You can change it later."
      footnote="Your client sites live inside this workspace. You can invite your team once it exists."
    >
      <OnboardingForm />
    </EntrySheet>
  );
}
