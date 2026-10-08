import { asUser, getWorkspacePlanStatus, schema } from "@svp/db";
import { asc, eq } from "drizzle-orm";
import { Check, Minus } from "lucide-react";
import { PageHeader, Sheet } from "@/components/ui/sheet";
import { StatusTag } from "@/components/ui/status-tag";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/format";
import { getDb } from "@/server/db";
import { requireSession } from "@/server/session";
import { requireWorkspace } from "@/server/workspace";
import { RedeemForm } from "./redeem-form";

export default async function PlansPage() {
  const session = await requireSession();
  const workspace = await requireWorkspace(session);
  const [plans, status] = await Promise.all([
    asUser(getDb(), { sub: session.userId }, (tx) =>
      tx.select().from(schema.plans).where(eq(schema.plans.isPublic, true)).orderBy(asc(schema.plans.rank)),
    ),
    getWorkspacePlanStatus(getDb(), workspace.id),
  ]);
  const current = status.plan;
  const SOURCE: Record<string, string> = { code: "via access code", manual: "granted by an admin", trial: "trial", stripe: "subscription" };
  const rows: { label: string; value: (p: (typeof plans)[number]) => React.ReactNode }[] = [
    { label: "Projects", value: (p) => p.limits.projects },
    { label: "Pages per scan", value: (p) => p.limits.pagesPerScan.toLocaleString("en-US") },
    { label: "AI credits / month", value: (p) => p.limits.aiCreditsPerMonth.toLocaleString("en-US") },
    {
      label: "Push and rollback",
      value: (p) =>
        p.features.push ? (
          <span className="inline-flex items-center gap-1"><Check aria-hidden className="size-4 text-ink" strokeWidth={2} />Yes</span>
        ) : (
          <span className="inline-flex items-center gap-1 text-muted"><Minus aria-hidden className="size-4" strokeWidth={2} />No</span>
        ),
    },
  ];
  const col = (id: string) => (id === current.id ? "bg-sunken" : "");

  return (
    <>
      <PageHeader title="Plans">
        Current plan: <span className="font-medium text-ink">{current.name}</span>
        {status.source && <> · {SOURCE[status.source] ?? status.source}</>}
        {status.endsAt && <> · until <span className="font-medium text-ink">{formatDate(status.endsAt)}</span></>}
      </PageHeader>

      <ul className="flex flex-col gap-3 sm:hidden">
        {plans.map((p) => (
          <li key={p.id} className={cn("rounded-md border bg-surface", p.id === current.id ? "border-rule-strong" : "border-rule")}>
            <div className="flex items-center justify-between gap-3 border-b border-rule px-4 py-3">
              <h2 className="text-[15px] font-semibold">{p.name}</h2>
              {p.id === current.id && <StatusTag tone="neutral" mark="check">Your plan</StatusTag>}
            </div>
            <dl className="grid grid-cols-[1fr_auto] gap-x-4 px-4 py-1 text-sm tabular-nums">
              {rows.map((r) => (
                <div key={r.label} className="col-span-2 grid grid-cols-subgrid border-b border-rule py-2.5 last:border-0">
                  <dt className="text-muted">{r.label}</dt>
                  <dd className="text-right">{r.value(p)}</dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>

      <div className="relative hidden overflow-x-auto rounded-md border border-rule bg-surface sm:block">
        <table className="w-full min-w-[640px] text-sm tabular-nums">
          <caption className="sr-only">Plan comparison</caption>
          <thead>
            <tr className="border-b border-rule">
              <td className="w-[28%] p-4" />
              {plans.map((p) => (
                <th key={p.id} scope="col" aria-current={p.id === current.id ? "true" : undefined} className={cn("p-4 text-left align-top", col(p.id))}>
                  <div className="flex flex-col items-start gap-2">
                    <span className="text-[15px] font-semibold">{p.name}</span>
                    {p.id === current.id ? <StatusTag tone="neutral" mark="check">Your plan</StatusTag> : <span className="h-6" aria-hidden />}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label} className="border-b border-rule last:border-0">
                <th scope="row" className="p-4 text-left font-normal text-muted">{r.label}</th>
                {plans.map((p) => <td key={p.id} className={cn("p-4", col(p.id))}>{r.value(p)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Sheet title="Have an access code?" titleId="redeem-heading" className="max-w-[720px]">
        <div className="flex flex-col gap-4">
          <p className="text-sm text-muted">Testers receive a code that unlocks a paid plan for a set time. Only the workspace owner can apply it.</p>
          <RedeemForm />
        </div>
      </Sheet>
    </>
  );
}
