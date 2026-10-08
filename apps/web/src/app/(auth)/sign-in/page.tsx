import { redirect } from "next/navigation";
import { EntrySheet } from "@/components/shell/entry-sheet";
import { safeNext } from "@/lib/safe-next";
import { googleAuthEnabled } from "@/server/env";
import { getSession } from "@/server/session";
import { SignInForm } from "./sign-in-form";

export default async function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  const params = await searchParams;
  const next = safeNext(typeof params.next === "string" ? params.next : undefined);
  if (await getSession()) redirect(next);
  return (
    <EntrySheet
      title="Sign in"
      lede="New here? Signing in creates your account."
      footnote="No password needed. We email you a 6-digit code that expires after 10 minutes."
    >
      <SignInForm next={next} googleEnabled={googleAuthEnabled()} />
    </EntrySheet>
  );
}
