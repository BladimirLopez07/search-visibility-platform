import { getWorkspacePlanStatus } from "@svp/db";
import { ShieldCheck } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { StatusTag } from "@/components/ui/status-tag";
import { formatDate } from "@/lib/format";
import { inputClass } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { getDb } from "@/server/db";
import { requireSession } from "@/server/session";
import { createSupabaseServerClient } from "@/server/supabase";
import { ExampleReport } from "./example-report";
import { requireWorkspace } from "@/server/workspace";

const STEPS = [
  { title: "Scan", text: "Scores for SEO, AEO, and GEO from a public scan. No plugin needed." },
  { title: "Connect WordPress", text: "Install the plugin to turn findings into fixes." },
  { title: "Push fixes", text: "Staging first, with approval, verification, and rollback." },
];

export default async function AppHome() {
  const session = await requireSession();
  const workspace = await requireWorkspace(session);
  const supabase = await createSupabaseServerClient();
  const [{ plan, endsAt }, { data: factors }] = await Promise.all([
    getWorkspacePlanStatus(getDb(), workspace.id),
    supabase.auth.mfa.listFactors(),
  ]);
  const mfaOn = (factors?.totp?.length ?? 0) > 0;
  return (
    <>
      <section aria-labelledby="scan-heading" className="rounded-md border border-rule bg-surface">
        <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-rule px-5 py-3 text-sm">
          <p className="text-muted">
            Plan: <span className="font-medium text-ink">{plan.name}</span>{endsAt && <> · until {formatDate(endsAt)}</>} · <Link href="/app/plans" className="text-accent underline hover:text-accent-hover">Change</Link>
          </p>
          <p className="text-muted"><span className="tabular-nums">0</span> projects</p>
        </header>
        <div className="flex flex-col items-center gap-6 px-5 py-14 text-center md:py-20">
          <div className="flex flex-col gap-2">
            <h1 id="scan-heading" className="text-3xl font-semibold tracking-[-0.02em] text-balance">Scan your site</h1>
            <p className="text-muted">Get SEO, AEO, and GEO scores in about 30 seconds. No plugin needed.</p>
          </div>
          <div className="flex w-full max-w-[560px] flex-col gap-2 sm:flex-row">
            <label htmlFor="scan-url" className="sr-only">Website address</label>
            <input id="scan-url" aria-describedby="scan-note" disabled placeholder="https://yoursite.com" className={cn(inputClass, "h-12 flex-none text-[15px] sm:flex-1")} />
            <Button size="lg" disabled>Scan</Button>
          </div>
          <p id="scan-note" className="flex flex-wrap items-center justify-center gap-2 text-sm text-muted">
            <StatusTag tone="neutral" mark="clock">Coming next release</StatusTag>
            Until then, the example below shows what a scan returns.
          </p>
        </div>
        <ol className="grid border-t border-rule md:grid-cols-3">
          {STEPS.map((s, i) => (
            <li key={s.title} className="flex gap-3 border-rule p-5 not-last:border-b md:not-last:border-r md:not-last:border-b-0">
              <span aria-hidden className="flex size-6 shrink-0 items-center justify-center rounded-sm border border-rule-strong text-xs font-semibold text-muted tabular-nums">{i + 1}</span>
              <div className="flex flex-col gap-1">
                <h2 className="text-sm font-semibold">{s.title}</h2>
                <p className="text-sm text-muted">{s.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <ExampleReport />

      {!mfaOn && (
        <aside aria-label="Account security" className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-rule bg-surface px-5 py-4">
          <p className="flex items-center gap-2.5 text-sm">
            <ShieldCheck aria-hidden className="size-4 shrink-0 text-muted" strokeWidth={1.75} />
            While you wait: protect your account with two-step verification.
          </p>
          <Link href="/app/settings/security" className="text-sm font-medium text-accent underline hover:text-accent-hover">Turn it on</Link>
        </aside>
      )}
    </>
  );
}
