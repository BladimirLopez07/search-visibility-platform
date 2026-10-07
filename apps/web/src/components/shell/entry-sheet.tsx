import type { ReactNode } from "react";
import { Wordmark } from "./app-shell";

/** Signed-out and first-run screens: one narrow ruled sheet, centered on the ground. */
export function EntrySheet({ title, lede, footnote, children }: { title: string; lede: ReactNode; footnote?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center px-4 py-10 sm:justify-center">
      <div className="flex w-full max-w-[400px] flex-col gap-6">
        <Wordmark />
        <main className="rounded-md border border-rule bg-surface">
          <header className="flex flex-col gap-1.5 border-b border-rule px-6 pt-6 pb-5">
            <h1 className="text-xl font-semibold tracking-[-0.01em]">{title}</h1>
            <p className="text-sm text-muted">{lede}</p>
          </header>
          <div className="px-6 py-6">{children}</div>
        </main>
        {footnote && <p className="px-1 text-xs text-muted">{footnote}</p>}
      </div>
    </div>
  );
}
