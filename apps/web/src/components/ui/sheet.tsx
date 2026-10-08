import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/** A ruled report sheet: white, 1px rule, no shadow. Optional header row separated by a rule. */
export function Sheet({ title, titleId, aside, children, className }: { title?: string; titleId?: string; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section aria-labelledby={title ? titleId : undefined} className={cn("rounded-md border border-rule bg-surface", className)}>
      {title && (
        <header className="flex min-h-12 items-center justify-between gap-3 border-b border-rule px-5 py-3">
          <h2 id={titleId} className="text-[15px] font-semibold">{title}</h2>
          {aside}
        </header>
      )}
      <div className="p-5">{children}</div>
    </section>
  );
}

export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="flex flex-col gap-1 border-b border-rule pb-5">
      <h1 className="text-2xl font-semibold tracking-[-0.01em] text-balance">{title}</h1>
      {children && <div className="text-sm text-muted">{children}</div>}
    </header>
  );
}
