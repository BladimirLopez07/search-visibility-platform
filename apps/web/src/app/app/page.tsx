import { getWorkspacePlan } from "@svp/db";
import Link from "next/link";
import { getDb } from "@/server/db";
import { requireSession } from "@/server/session";
import { getCurrentWorkspace } from "@/server/workspace";

export default async function AppHome() {
  const session = await requireSession();
  const workspace = (await getCurrentWorkspace(session))!;
  const plan = await getWorkspacePlan(getDb(), workspace.id);
  return (
    <section className="flex flex-col gap-6">
      <p className="text-sm text-muted">
        Plan: <span className="font-medium text-ink">{plan.name}</span> · <Link href="/app/plans" className="underline">Change</Link>
      </p>
      <div className="flex flex-col gap-3 rounded-lg border border-rule bg-surface p-6">
        <h1 className="text-2xl font-semibold">Scan your site</h1>
        <p className="text-sm text-muted">Get SEO, AEO, and GEO scores in about 30 seconds. No plugin needed.</p>
        <div className="flex gap-2">
          <label htmlFor="scan-url" className="sr-only">Website address</label>
          <input id="scan-url" disabled placeholder="https://yoursite.com" className="h-10 flex-1 rounded-md border border-rule bg-ground px-3 text-sm" />
          <button type="button" disabled className="h-10 rounded-md bg-accent px-4 text-sm font-medium text-accent-ink opacity-60">Scan</button>
        </div>
        <p className="text-xs text-muted">Scanning arrives in the next release.</p>
      </div>
    </section>
  );
}
