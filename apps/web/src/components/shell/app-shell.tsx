import { LogOut } from "lucide-react";
import type { ReactNode } from "react";
import { SidebarNav, type NavItem } from "./sidebar-nav";

export function Wordmark() {
  return (
    <span className="flex items-center gap-2 text-[15px] font-semibold tracking-[-0.01em] text-ink">
      <svg aria-hidden viewBox="0 0 16 16" className="size-4 text-ink">
        <rect x="1" y="1" width="14" height="14" rx="2" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <path d="M4 5.5h8M4 8h5M4 10.5h6.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
      WP Dashboard
    </span>
  );
}

/** Left sidebar (top bar under md) beside a ruled content column. */
export function AppShell({ context, navLabel, nav, footer, children }: { context: ReactNode; navLabel: string; nav: NavItem[]; footer?: ReactNode; children: ReactNode }) {
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[232px_1fr]">
      <a href="#main" className="sr-only rounded-md bg-surface px-3 py-2 text-sm font-medium text-accent focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:border focus:border-rule">Skip to content</a>
      <aside className="border-b border-rule bg-surface md:border-r md:border-b-0">
        <div className="flex flex-col gap-4 px-3 py-3 md:sticky md:top-0 md:h-dvh md:gap-6 md:py-5">
        <div className="flex items-center justify-between gap-3 px-2.5 md:flex-col md:items-start md:gap-4">
          <Wordmark />
          <div className="min-w-0 md:w-full md:border-t md:border-rule md:pt-4">{context}</div>
        </div>
        <SidebarNav label={navLabel} items={nav} />
        {footer && <div className="hidden md:mt-auto md:block md:border-t md:border-rule md:pt-3">{footer}</div>}
        </div>
      </aside>
      <main id="main" className="min-w-0 px-4 py-8 md:px-10 md:py-10">
        <div className="mx-auto flex max-w-[1080px] flex-col gap-8">{children}</div>
        {footer && <div className="mt-10 border-t border-rule pt-4 md:hidden">{footer}</div>}
      </main>
    </div>
  );
}

export function SignOutButton() {
  return (
    <form action="/auth/sign-out" method="post">
      <button type="submit" className="flex h-9 w-full items-center gap-2.5 rounded-md px-2.5 text-sm text-muted transition-colors duration-150 hover:bg-sunken hover:text-ink">
        <LogOut aria-hidden className="size-4" strokeWidth={1.75} />
        Sign out
      </button>
    </form>
  );
}
