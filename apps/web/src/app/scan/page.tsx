import type { Metadata } from "next";
import Link from "next/link";
import { ScoreAreas } from "@/components/score-areas";
import { PublicShell } from "@/components/shell/public-shell";
import { turnstileSiteKey } from "@/server/env";
import { getSession } from "@/server/session";
import { ScanForm } from "./scan-form";

export const metadata: Metadata = {
  title: "Free SEO, AEO, and GEO readiness check",
  description: "Scan up to 10 pages of any website and see how ready it is for Google, answer engines, and AI search, with the top issues explained.",
};

export default async function ScanPage() {
  const signedIn = Boolean(await getSession());
  return (
    <PublicShell signedIn={signedIn}>
      <div className="flex flex-col gap-3">
        <h1 className="max-w-[22ch] text-3xl font-semibold tracking-[-0.02em] text-balance md:text-4xl">How ready is your site for search and AI answers?</h1>
        <p className="max-w-[60ch] text-muted">
          We check up to 10 pages in about 30 seconds and score SEO, AEO, and GEO readiness. Every point comes from a check you can read.
        </p>
      </div>
      <ScanForm siteKey={signedIn ? null : turnstileSiteKey()} />
      <ScoreAreas />
      <p className="text-xs text-muted">
        We read public pages only and follow each site&apos;s robots.txt.{" "}
        <Link href="/bot" className="text-accent underline hover:text-accent-hover">About our crawler</Link>
      </p>
    </PublicShell>
  );
}
