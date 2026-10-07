import Link from "next/link";
import { requirePlatformAdmin } from "@/server/admin";

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  await requirePlatformAdmin();
  return (
    <div className="min-h-dvh">
      <header className="flex items-center gap-4 border-b border-rule bg-surface px-4 py-3">
        <span className="font-semibold">Platform admin</span>
        <nav aria-label="Admin" className="text-sm"><Link href="/admin/codes">Access codes</Link></nav>
        <Link href="/app" className="ml-auto text-sm text-muted">Back to app</Link>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-8">{children}</main>
    </div>
  );
}
