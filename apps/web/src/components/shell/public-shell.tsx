import Link from "next/link";
import type { ReactNode } from "react";
import { Wordmark } from "./app-shell";

/** Public pages outside the app shell: the scan form, results, and the bot page. */
export function PublicShell({ signedIn, children }: { signedIn: boolean; children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex items-center justify-between border-b border-rule bg-surface px-4 py-3 md:px-10">
        <Wordmark />
        <Link href={signedIn ? "/app" : "/sign-in"} className="text-sm font-medium text-accent underline hover:text-accent-hover">
          {signedIn ? "Open the app" : "Sign in"}
        </Link>
      </header>
      <main id="main" className="mx-auto flex w-full max-w-[880px] flex-1 flex-col gap-8 px-4 py-10 md:py-14">
        {children}
      </main>
    </div>
  );
}
