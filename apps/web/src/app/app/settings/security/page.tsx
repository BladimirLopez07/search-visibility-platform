import { PageHeader, Sheet } from "@/components/ui/sheet";
import { StatusTag } from "@/components/ui/status-tag";
import { safeNext } from "@/lib/safe-next";
import { requireSession } from "@/server/session";
import { createSupabaseServerClient } from "@/server/supabase";
import { MfaPanel } from "./mfa-panel";

export default async function SecurityPage({ searchParams }: PageProps<"/app/settings/security">) {
  const session = await requireSession();
  const params = await searchParams;
  const next = safeNext(typeof params.next === "string" ? params.next : undefined, "/app/settings/security");
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.mfa.listFactors();
  const hasFactor = (data?.totp?.length ?? 0) > 0;
  return (
    <>
      <PageHeader title="Security">Signed in as <span className="font-medium text-ink">{session.email ?? "unknown"}</span></PageHeader>
      <Sheet
        title="Two-step verification"
        titleId="mfa-heading"
        className="max-w-[720px]"
        aside={hasFactor ? <StatusTag tone="pass">On</StatusTag> : <StatusTag tone="neutral">Off</StatusTag>}
      >
        <MfaPanel hasFactor={hasFactor} aal={session.aal} next={next} />
      </Sheet>
    </>
  );
}
