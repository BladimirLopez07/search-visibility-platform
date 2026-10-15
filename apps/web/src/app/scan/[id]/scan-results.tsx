import type { Issue, ScanResult } from "@svp/core";
import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { ScoreBand } from "@/components/ui/score-band";
import { PageHeader, Sheet } from "@/components/ui/sheet";
import { StatusTag } from "@/components/ui/status-tag";

const SEVERITY = {
  critical: { tone: "fail", word: "Critical" },
  warning: { tone: "warn", word: "Warning" },
  notice: { tone: "neutral", word: "Notice" },
} as const;
const FAMILY = { seo: "SEO", aeo: "AEO", geo: "GEO" } as const;
const AFFECTED_SHOWN = 5;

/** Whole points: decimals read as false precision for an estimate. */
const pointsLabel = (n: number) => (n < 0.5 ? "less than 1 point" : `up to +${Math.round(n)} ${Math.round(n) === 1 ? "point" : "points"}`);

/** A page address as a short path ("/about"); the full address when it's on another host. */
function shortUrl(url: string, origin: string): string {
  try {
    const u = new URL(url);
    return u.origin === origin ? `${u.pathname}${u.search}` : url;
  } catch {
    return url;
  }
}

function IssueRow({ issue, open, origin }: { issue: Issue; open: boolean; origin: string }) {
  const severity = SEVERITY[issue.severity];
  const points = issue.blocker ? "Affects all three scores" : `${FAMILY[issue.family]} · ${pointsLabel(issue.pointsToGain)}`;
  const extraPages = issue.pageCount - Math.min(issue.pages.length, AFFECTED_SHOWN);
  return (
    <li className="border-b border-rule last:border-0">
      <details data-testid="issue" open={open} className="group">
        <summary className="flex cursor-pointer list-none items-start gap-3 px-5 py-4 hover:bg-sunken/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden">
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <StatusTag tone={severity.tone}>{severity.word}</StatusTag>
              {issue.tier === "emerging" && <StatusTag tone="neutral" mark="clock">Emerging</StatusTag>}
            </div>
            <span className="text-sm font-medium">{issue.title}</span>
            <span className="text-xs text-muted tabular-nums">
              {points} · {issue.pageCount > 0 ? `${issue.pageCount} ${issue.pageCount === 1 ? "page" : "pages"}` : "Whole site"}
            </span>
          </div>
          <ChevronRight aria-hidden className="mt-1 size-4 shrink-0 text-muted transition-transform duration-150 group-open:rotate-90 motion-reduce:transition-none" strokeWidth={1.75} />
        </summary>
        <div className="flex flex-col gap-3 px-5 pb-5">
          <p className="text-sm text-muted"><span className="font-medium text-ink">Why it matters: </span>{issue.why}</p>
          <p className="text-sm"><span className="font-medium">How to fix: </span>{issue.fix}</p>
          <p className="text-xs text-muted [overflow-wrap:anywhere]"><span className="font-medium">Example: </span>{issue.example}</p>
          {issue.pages.length > 0 && (
            <div className="flex flex-col gap-1">
              <p className="text-xs font-medium text-muted">{issue.pageCount === 1 ? "Affected page" : "Affected pages"}</p>
              <ul className="flex flex-col gap-0.5 text-xs text-muted">
                {issue.pages.slice(0, AFFECTED_SHOWN).map((url) => <li key={url} className="break-all">{shortUrl(url, origin)}</li>)}
                {extraPages > 0 && <li>and {extraPages} more</li>}
              </ul>
            </div>
          )}
        </div>
      </details>
    </li>
  );
}

/** Signed out: top 5 issues only; the rest never reach the browser. Signed in: every issue. */
export function ScanResults({ scanId, origin, result, signedIn }: { scanId: string; origin: string; result: ScanResult; signedIn: boolean }) {
  const host = new URL(origin).host;
  const shown = signedIn ? result.issues : result.issues.slice(0, 5);
  const hidden = result.issues.length - shown.length;
  const openCount = signedIn ? 3 : shown.length;
  return (
    <>
      <PageHeader title={`Readiness report: ${host}`}>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
          <span className="tabular-nums">Scanned {result.pagesScanned} of {result.pagesFound} pages found</span>
          <span aria-hidden>·</span>
          <span>Scoring {result.scoringVersion}</span>
          {result.partial && <StatusTag tone="neutral" mark="clock">Partial scan</StatusTag>}
        </div>
        {result.partial && <p className="mt-1.5 text-xs">The site was slow or the time limit was reached, so some pages were not checked.</p>}
      </PageHeader>

      <Sheet title="Readiness scores" titleId="scores-heading">
        {/* Three across at every width: the scores are read together. */}
        <div className="grid grid-cols-3">
          {([["SEO readiness", result.scores.seo], ["AEO readiness", result.scores.aeo], ["GEO readiness", result.scores.geo]] as const).map(([label, score]) => (
            <div key={label} className="min-w-0 px-3 first:pl-0 last:pr-0 not-first:border-l not-first:border-rule sm:px-6">
              <ScoreBand label={label} score={score} />
            </div>
          ))}
        </div>
        <p className="mt-5 border-t border-rule pt-4 text-xs text-muted">Readiness measures what this site controls. It isn&apos;t a ranking or a prediction of AI citations.</p>
      </Sheet>

      <Sheet
        title={signedIn ? "Issues" : "Top issues"}
        titleId="issues-heading"
        aside={result.issues.length > 0 ? <span className="text-xs text-muted tabular-nums">{result.issues.length} found</span> : undefined}
      >
        <div className="-m-5">
          {shown.length === 0 ? (
            <p className="p-5 text-sm text-muted">No issues found on the pages we checked.</p>
          ) : (
            <ol className="flex flex-col">{shown.map((issue, i) => <IssueRow key={issue.checkId} issue={issue} open={i < openCount} origin={origin} />)}</ol>
          )}
          {hidden > 0 && (
            <div className="flex flex-col gap-3 border-t border-rule px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm">
                <span className="font-medium tabular-nums">{hidden} more {hidden === 1 ? "issue" : "issues"}.</span> Sign in free to see them all.
              </p>
              <Link href={`/sign-in?next=${encodeURIComponent(`/scan/${scanId}`)}`} className={buttonVariants({ size: "sm", className: "w-fit" })}>Sign in free</Link>
            </div>
          )}
        </div>
      </Sheet>

      {result.info.length > 0 && (
        <Sheet title="Also worth knowing" titleId="info-heading">
          <dl className="-m-5 flex flex-col">
            {result.info.map((line) => (
              <div key={line.checkId} className="flex flex-col gap-1 border-b border-rule px-5 py-3 last:border-0 sm:flex-row sm:gap-4">
                <dt className="text-sm font-medium sm:w-48 sm:shrink-0">{line.title}</dt>
                <dd className="text-sm text-muted">{line.finding}</dd>
              </div>
            ))}
          </dl>
        </Sheet>
      )}

      <Link href="/scan" className={buttonVariants({ intent: "secondary", className: "w-fit" })}>Scan another site</Link>
    </>
  );
}
