import { asUser, getWorkspacePlan, schema } from "@svp/db";
import { asc, eq } from "drizzle-orm";
import { getDb } from "@/server/db";
import { requireSession } from "@/server/session";
import { getCurrentWorkspace } from "@/server/workspace";
import { RedeemForm } from "./redeem-form";

export default async function PlansPage() {
  const session = await requireSession();
  const workspace = (await getCurrentWorkspace(session))!;
  const [plans, current] = await Promise.all([
    asUser(getDb(), { sub: session.userId }, (tx) =>
      tx.select().from(schema.plans).where(eq(schema.plans.isPublic, true)).orderBy(asc(schema.plans.rank)),
    ),
    getWorkspacePlan(getDb(), workspace.id),
  ]);
  return (
    <section className="flex flex-col gap-8">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">Plans</h1>
        <p className="text-sm text-muted">Current plan: <span className="font-medium text-ink">{current.name}</span></p>
      </header>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {plans.map((p) => (
          <li key={p.id} className="flex flex-col gap-2 rounded-lg border border-rule bg-surface p-4" aria-current={p.id === current.id ? "true" : undefined}>
            <h2 className="font-semibold">{p.name}</h2>
            <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-sm tabular-nums">
              <dt className="text-muted">Projects</dt><dd>{p.limits.projects}</dd>
              <dt className="text-muted">Pages per scan</dt><dd>{p.limits.pagesPerScan.toLocaleString("en-US")}</dd>
              <dt className="text-muted">AI credits / month</dt><dd>{p.limits.aiCreditsPerMonth.toLocaleString("en-US")}</dd>
              <dt className="text-muted">Push and rollback</dt><dd>{p.features.push ? "Yes" : "No"}</dd>
            </dl>
            {p.id === current.id && <p className="text-xs font-medium text-pass">Your plan</p>}
          </li>
        ))}
      </ul>
      <section aria-labelledby="redeem-heading" className="flex flex-col gap-3 rounded-lg border border-rule bg-surface p-6">
        <h2 id="redeem-heading" className="font-semibold">Have an access code?</h2>
        <RedeemForm />
      </section>
    </section>
  );
}
