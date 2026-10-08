import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Wordmark } from "@/components/shell/app-shell";
import { buttonVariants } from "@/components/ui/button";
import { getSession } from "@/server/session";

const SCORES = [
  { name: "SEO", text: "Classic search: titles, links, structure, speed." },
  { name: "AEO", text: "Answer engines: questions answered first, clean schema." },
  { name: "GEO", text: "AI search: crawler access, entity clarity, llms.txt." },
];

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
        </div>
        <dl className="grid border-t border-rule sm:grid-cols-3">
          {SCORES.map((s) => (
            <div key={s.name} className="flex flex-col gap-1 border-b border-rule py-4 sm:border-b-0 sm:py-5 sm:pr-6 sm:not-first:border-l sm:not-first:pl-6">
              <dt className="text-sm font-semibold text-ink">{s.name}</dt>
              <dd className="text-sm text-muted">{s.text}</dd>
            </div>
          ))}
        </dl>
      </main>
    </div>
  );
}
