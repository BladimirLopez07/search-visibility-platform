import { can } from "@svp/core";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell, SignOutButton } from "@/components/shell/app-shell";
import type { NavItem } from "@/components/shell/sidebar-nav";
import { requireSession } from "@/server/session";
import { getCurrentWorkspace, listMyWorkspaces } from "@/server/workspace";

export default async function AppLayout({ children }: LayoutProps<"/app">) {
  const session = await requireSession();
  const [workspace, mine] = await Promise.all([getCurrentWorkspace(session), listMyWorkspaces(session)]);
  if (!workspace) redirect("/onboarding");
  const nav: NavItem[] = [
    { href: "/app", label: "Projects", icon: "projects", exact: true },
    { href: "/app/plans", label: "Plans", icon: "plans" },
    // Hidden for roles that can't manage members; the page re-checks on the server.
    ...(can(workspace.role, "members.manage") ? [{ href: "/app/settings/members", label: "Members", icon: "members" } as const] : []),
    { href: "/app/settings/security", label: "Security", icon: "security" },
  ];
  return (
    <AppShell
      navLabel="Main"
      context={
        <div className="flex min-w-0 flex-col">
          <span className="text-xs text-muted">Workspace</span>
          <span className="truncate text-sm font-semibold">{workspace.name}</span>
          {mine.length > 1 && (
            <Link href="/app/workspaces" className="w-fit text-xs text-accent underline hover:text-accent-hover">Switch workspace</Link>
          )}
        </div>
      }
      nav={nav}
      footer={<SignOutButton />}
    >
      {children}
    </AppShell>
  );
}
