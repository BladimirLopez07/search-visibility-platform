import { schema } from "@svp/db";
import { desc } from "drizzle-orm";
import { requirePlatformAdmin } from "@/server/admin";
import { getDb } from "@/server/db";
import { Button } from "@/components/ui/button";
import { CreateCodeForm } from "./create-code-form";
import { revokeCodeAction } from "./actions";

const fmt = (d: Date | null) => (d ? d.toLocaleDateString("en-US", { dateStyle: "medium" }) : "—");

export default async function CodesPage() {
  await requirePlatformAdmin();
  const codes = await getDb().select().from(schema.accessCodes).orderBy(desc(schema.accessCodes.createdAt)).limit(200);
  const now = new Date();
  return (
    <section className="flex flex-col gap-8">
      <h1 className="text-2xl font-semibold">Access codes</h1>
      <div className="rounded-lg border border-rule bg-surface p-6"><CreateCodeForm /></div>
      <div className="overflow-x-auto rounded-lg border border-rule bg-surface">
        <table className="w-full text-sm tabular-nums">
          <caption className="sr-only">Access codes</caption>
          <thead className="border-b border-rule text-left text-muted">
            <tr><th scope="col" className="p-3">Code</th><th scope="col" className="p-3">Plan</th><th scope="col" className="p-3">Days</th><th scope="col" className="p-3">Used</th><th scope="col" className="p-3">Expires</th><th scope="col" className="p-3">Status</th><th scope="col" className="p-3">Note</th><th scope="col" className="p-3"><span className="sr-only">Actions</span></th></tr>
          </thead>
          <tbody>
            {codes.map((c) => {
              const status = c.revokedAt ? "Revoked" : c.expiresAt && c.expiresAt <= now ? "Expired" : c.redeemedCount >= c.maxRedemptions ? "Used up" : "Active";
              return (
                <tr key={c.id} className="border-b border-rule last:border-0">
                  <td className="p-3 font-mono">{c.codeHint}</td>
                  <td className="p-3">{c.planId}</td>
                  <td className="p-3">{c.durationDays}</td>
                  <td className="p-3">{c.redeemedCount} / {c.maxRedemptions}</td>
                  <td className="p-3">{fmt(c.expiresAt)}</td>
                  <td className="p-3">{status}</td>
                  <td className="p-3">{c.note ?? ""}</td>
                  <td className="p-3 text-right">
                    {status === "Active" && (
                      <form action={revokeCodeAction}>
                        <input type="hidden" name="codeId" value={c.id} />
                        <Button type="submit" intent="ghost" size="sm" aria-label={`Revoke ${c.codeHint}`}>Revoke</Button>
                      </form>
                    )}
                  </td>
                </tr>
              );
            })}
            {codes.length === 0 && <tr><td colSpan={8} className="p-6 text-center text-muted">No codes yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}
