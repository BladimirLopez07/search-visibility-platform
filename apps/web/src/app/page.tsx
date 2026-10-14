import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Wordmark } from "@/components/shell/app-shell";
import { ScoreAreas } from "@/components/score-areas";
import { buttonVariants } from "@/components/ui/button";
import { getSession } from "@/server/session";

export default async function Home() {
  if (await getSession()) redirect("/app");
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex items-center justify-between border-b border-rule bg-surface px-4 py-3 md:px-10">
        <Wordmark />
        <Link href="/sign-in" className="text-sm font-medium text-accent hover:text-accent-hover">Sign in</Link>
      </header>
      <main className="mx-auto flex w-full max-w-[880px] flex-1 flex-col justify-center gap-10 px-4 py-16">
        <div className="flex flex-col gap-4">
          <h1 className="max-w-[18ch] text-4xl font-semibold tracking-[-0.02em] text-balance md:text-5xl">Fix, don&apos;t just report.</h1>
          <p className="max-w-[56ch] text-lg text-muted">SEO, AEO, and GEO scores for your WordPress sites, with fixes you can push in one click.</p>
          <Link href="/sign-in" className={buttonVariants({ size: "lg", className: "mt-2 w-fit" })}>
            Get started <ArrowRight aria-hidden className="size-4" strokeWidth={2} />
          </Link>
          <Link href="/scan" className="w-fit text-sm font-medium text-accent underline hover:text-accent-hover">Or check a site&apos;s readiness for free</Link>
        </div>
        <ScoreAreas />
      </main>
    </div>
  );
}
