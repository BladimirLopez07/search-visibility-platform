import { schema } from "@svp/db";
import { desc } from "drizzle-orm";
import Link from "next/link";
import { ConfirmAction } from "@/components/ui/confirm-action";
import { PageHeader, Sheet } from "@/components/ui/sheet";
import { StatusTag } from "@/components/ui/status-tag";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/format";
import { requirePlatformAdmin } from "@/server/admin";
import { getDb } from "@/server/db";
import { revokeCodeAction } from "./actions";
import { CreateCodeForm } from "./create-code-form";

const LIMIT = 500;
const STATUSES = ["Active", "Used up", "Expired", "Revoked"] as const;
type Status = (typeof STATUSES)[number];
const TONE = { Active: "pass", Revoked: "neutral", Expired: "neutral", "Used up": "neutral" } as const;
const FILTERS = [{ key: "all", label: "All" }, ...STATUSES.map((s) => ({ key: s.toLowerCase().replace(" ", "-"), label: s }))];

export default async function CodesPage({ searchParams }: PageProps<"/admin/codes">) {
  await requirePlatformAdmin();
  const params = await searchParams;
  const filter = FILTERS.find((f) => f.key === params.status)?.key ?? "all";
  const rows = await getDb().select().from(schema.accessCodes).orderBy(desc(schema.accessCodes.createdAt)).limit(LIMIT);
  const now = new Date();
  const codes = rows.map((c) => {
    const status: Status = c.revokedAt ? "Revoked" : c.expiresAt && c.expiresAt <= now ? "Expired" : c.redeemedCount >= c.maxRedemptions ? "Used up" : "Active";
    return { ...c, status };
  });
  const counts = Object.fromEntries(FILTERS.map((f) => [f.key, f.key === "all" ? codes.length : codes.filter((c) => c.status === f.label).length]));
  const shown = filter === "all" ? codes : codes.filter((c) => c.status === FILTERS.find((f) => f.key === filter)!.label);
  const th = "px-4 py-3 text-left text-xs font-medium text-muted";

  return (
    <>
      <PageHeader title="Access codes">Codes unlock a paid plan for testers. The full code is shown once, at creation.</PageHeader>
      <Sheet title="New code" titleId="new-code-heading"><CreateCodeForm /></Sheet>

      <section aria-labelledby="codes-heading" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="codes-heading" className="text-[15px] font-semibold">Issued codes</h2>
          <p className="text-sm text-muted tabular-nums" aria-live="polite">
            Showing {shown.length} of {codes.length}{codes.length === LIMIT ? ` (newest ${LIMIT} only)` : ""}
          </p>
        </div>
        <nav aria-label="Filter codes by status" className="flex gap-1 overflow-x-auto border-b border-rule">
          {FILTERS.map((f) => {
            const active = f.key === filter;
            return (
              <Link
                key={f.key}
                href={f.key === "all" ? "/admin/codes" : `/admin/codes?status=${f.key}`}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "-mb-px flex h-9 items-center gap-1.5 border-b-2 px-3 text-sm whitespace-nowrap transition-colors duration-150",
                  active ? "border-ink font-medium text-ink" : "border-transparent text-muted hover:text-ink",
                )}
              >
                {f.label} <span className="text-xs text-muted tabular-nums">{counts[f.key]}</span>
              </Link>
            );
          })}
        </nav>

        <div className="relative overflow-x-auto rounded-md border border-rule bg-surface">
          <table className="w-full min-w-[760px] text-sm whitespace-nowrap">
            <caption className="sr-only">Access codes</caption>
            <thead className="border-b border-rule bg-sunken/60">
              <tr><th scope="col" className={th}>Code</th><th scope="col" className={th}>Status</th><th scope="col" className={th}>Note</th><th scope="col" className={th}>Plan</th><th scope="col" className={th}>Days</th><th scope="col" className={th}>Used</th><th scope="col" className={th}>Expires</th><th scope="col" className={th}><span className="sr-only">Actions</span></th></tr>
            </thead>
            <tbody>
              {shown.map((c) => (
                <tr key={c.id} className="border-b border-rule last:border-0 hover:bg-sunken/50">
                  <td className="px-4 py-3 font-mono text-[13px] tabular-nums">{c.codeHint}</td>
                  <td className="px-4 py-3"><StatusTag tone={TONE[c.status]}>{c.status}</StatusTag></td>
                  <td className="max-w-[28ch] truncate px-4 py-3" title={c.note ?? undefined}>{c.note ?? <span className="text-muted">—</span>}</td>
                  <td className="px-4 py-3 capitalize">{c.planId}</td>
                  <td className="px-4 py-3 tabular-nums">{c.durationDays}</td>
                  <td className="px-4 py-3 tabular-nums">{c.redeemedCount} / {c.maxRedemptions}</td>
                  <td className="px-4 py-3 tabular-nums">{c.expiresAt ? formatDate(c.expiresAt) : "—"}</td>
                  <td className="px-4 py-2 text-right">
                    {c.status === "Active" && (
                      <ConfirmAction
                        trigger="Revoke"
                        triggerLabel={`Revoke ${c.codeHint}`}
                        title={<>Revoke <span className="font-mono text-base">{c.codeHint}</span>?</>}
                        description={
                          <>
                            {c.note ? <>Issued for <span className="font-medium text-ink">{c.note}</span>. </> : null}
                            Nobody can redeem it after this. Workspaces that already redeemed it keep their plan. This can&apos;t be undone.
                          </>
                        }
                        confirmLabel="Revoke code"
                        action={revokeCodeAction.bind(null, c.id)}
                        successMessage={`${c.codeHint} revoked`}
                      />
                    )}
                  </td>
                </tr>
              ))}
              {shown.length === 0 && (
                <tr><td colSpan={8} className="px-4 py-10 text-center text-muted">{codes.length === 0 ? "No codes yet. Create one above." : "No codes with this status."}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
