import Link from "next/link";
import { redirect } from "next/navigation";
import { requireSession } from "@/server/session";
import { getCurrentWorkspace } from "@/server/workspace";

export default async function AppLayout({ children }: LayoutProps<"/app">) {
  const session = await requireSession();
  const workspace = await getCurrentWorkspace(session);
  if (!workspace) redirect("/onboarding");
  return (
    <div className="min-h-dvh">
      <header className="flex items-center justify-between border-b border-rule bg-surface px-4 py-3">
        <div className="flex items-center gap-4">
          <span className="font-semibold">{workspace.name}</span>
          <nav aria-label="Main" className="flex gap-3 text-sm">
            <Link href="/app">Projects</Link>
            <Link href="/app/plans">Plans</Link>
            <Link href="/app/settings/security">Security</Link>
          </nav>
        </div>
        <form action="/auth/sign-out" method="post">
          <button type="submit" className="text-sm text-muted hover:text-ink">Sign out</button>
        </form>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-8">{children}</main>
    </div>
  );
}
