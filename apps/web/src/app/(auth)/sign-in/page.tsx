import { redirect } from "next/navigation";
import { safeNext } from "@/lib/safe-next";
import { googleAuthEnabled } from "@/server/env";
import { getSession } from "@/server/session";
import { SignInForm } from "./sign-in-form";

export default async function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  const params = await searchParams;
  const next = safeNext(typeof params.next === "string" ? params.next : undefined);
  if (await getSession()) redirect(next);
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 px-4">
      <h1 className="text-2xl font-semibold">Sign in</h1>
      <p className="text-sm text-muted">New here? Signing in creates your account.</p>
      <SignInForm next={next} googleEnabled={googleAuthEnabled()} />
    </main>
  );
}
