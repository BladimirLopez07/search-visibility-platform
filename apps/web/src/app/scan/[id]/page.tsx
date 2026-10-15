import { isPublicScanExpired } from "@svp/core";
import { getPublicScan } from "@svp/db";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { PublicShell } from "@/components/shell/public-shell";
import { buttonVariants } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/sheet";
import { getDb } from "@/server/db";
import { getSession } from "@/server/session";
import { scanErrorMessage } from "../messages";
import { ScanProgress } from "./scan-progress";
import { ScanResults } from "./scan-results";

export const metadata: Metadata = { title: "Readiness report", robots: { index: false, follow: false } };

export default async function ScanResultPage({ params }: PageProps<"/scan/[id]">) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const scan = await getPublicScan(getDb(), id);
  if (!scan || isPublicScanExpired(scan.createdAt)) notFound();
  const signedIn = Boolean(await getSession());
  const host = new URL(scan.origin).host;

  return (
    <PublicShell signedIn={signedIn}>
      {scan.status === "queued" || scan.status === "running" ? (
        <ScanProgress id={scan.id} host={host} initial={{ status: scan.status, pagesTotal: scan.pagesTotal, pagesDone: scan.pagesDone }} />
      ) : scan.status === "failed" || !scan.result ? (
        <>
          <PageHeader title={`We couldn't scan ${host}`}>{scanErrorMessage(scan.error)}</PageHeader>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
            <Link href="/scan" className={buttonVariants({ intent: "secondary" })}>Try again</Link>
            {scan.error === "blocked_by_site" && (
              <Link href="/bot#allow" className="text-sm font-medium text-accent underline hover:text-accent-hover">How to allow our crawler</Link>
            )}
          </div>
        </>
      ) : (
        <ScanResults scanId={scan.id} origin={scan.origin} result={scan.result} signedIn={signedIn} />
      )}
    </PublicShell>
  );
}
