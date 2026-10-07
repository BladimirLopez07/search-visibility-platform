import Link from "next/link";
import { getSession } from "@/server/session";
import { redirect } from "next/navigation";

export default async function Home() {
  if (await getSession()) redirect("/app");
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-6 px-4">
      <h1 className="text-3xl font-semibold text-balance">Fix, don&apos;t just report.</h1>
      <p className="text-muted">SEO, AEO, and GEO scores for your WordPress sites, with fixes you can push in one click.</p>
      <Link href="/sign-in" className="w-fit rounded-md bg-accent px-4 py-2 font-medium text-accent-ink">Sign in</Link>
    </main>
  );
}
