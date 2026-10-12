import { AppShell, SignOutButton } from "@/components/shell/app-shell";
import { requirePlatformAdmin } from "@/server/admin";

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  await requirePlatformAdmin();
  return (
    <AppShell
      navLabel="Admin"
      context={
        <div className="flex flex-col">
          <span className="text-xs text-muted">Signed in as</span>
          <span className="text-sm font-semibold">Platform admin</span>
        </div>
      }
      nav={[
        { href: "/admin/codes", label: "Access codes", icon: "codes" },
        { href: "/admin/users", label: "Users", icon: "users" },
        { href: "/app", label: "Back to app", icon: "back", exact: true },
      ]}
      footer={<SignOutButton />}
    >
      {children}
    </AppShell>
  );
}
