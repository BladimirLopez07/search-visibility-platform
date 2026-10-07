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
    <section className="flex max-w-lg flex-col gap-4">
      <h1 className="text-2xl font-semibold">Security</h1>
      <div className="rounded-lg border border-rule bg-surface p-6">
        <h2 className="mb-3 font-semibold">Two-step verification</h2>
        <MfaPanel hasFactor={hasFactor} aal={session.aal} next={next} />
      </div>
    </section>
  );
}
