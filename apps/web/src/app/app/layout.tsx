import { redirect } from "next/navigation";
import { AppShell, SignOutButton } from "@/components/shell/app-shell";
import { requireSession } from "@/server/session";
import { getCurrentWorkspace } from "@/server/workspace";

export default async function AppLayout({ children }: LayoutProps<"/app">) {
  const session = await requireSession();
  const workspace = await getCurrentWorkspace(session);
  if (!workspace) redirect("/onboarding");
  return (
    <AppShell
      navLabel="Main"
      context={
        <div className="flex min-w-0 flex-col">
          <span className="text-xs text-muted">Workspace</span>
          <span className="truncate text-sm font-semibold">{workspace.name}</span>
        </div>
      }
      nav={[
        { href: "/app", label: "Projects", icon: "projects", exact: true },
        { href: "/app/plans", label: "Plans", icon: "plans" },
        { href: "/app/settings/security", label: "Security", icon: "security" },
      ]}
      footer={<SignOutButton />}
    >
      {children}
    </AppShell>
  );
}
