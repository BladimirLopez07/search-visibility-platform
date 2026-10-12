import { PageHeader, Sheet } from "@/components/ui/sheet";
import { requirePlatformAdmin } from "@/server/admin";
import { FindUserForm } from "./find-user-form";

export default async function AdminUsersPage() {
  await requirePlatformAdmin("/admin/users");
  return (
    <>
      <PageHeader title="Users">Reset two-step verification for someone who lost their authenticator app.</PageHeader>
      <Sheet title="Reset two-step verification" titleId="reset-heading" className="max-w-[720px]">
        <FindUserForm />
      </Sheet>
    </>
  );
}
