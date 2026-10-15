"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { PageHeader, Sheet } from "@/components/ui/sheet";

type Progress = { status: "queued" | "running" | "done" | "failed"; pagesTotal: number; pagesDone: number };

/** Polls progress every 1.5 s; when the scan ends, re-renders the page on the server to show results or the failure. */
export function ScanProgress({ id, host, initial }: { id: string; host: string; initial: Progress }) {
  const router = useRouter();
  const [progress, setProgress] = useState(initial);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      try {
        const res = await fetch(`/api/public-scans/${id}`, { cache: "no-store" });
        if (res.ok) {
          const next = (await res.json()) as Progress;
          if (stopped) return;
          setProgress(next);
          if (next.status === "done" || next.status === "failed") {
            router.refresh();
            return;
          }
        }
      } catch {
        // Network blip: keep polling.
      }
      if (!stopped) timer = setTimeout(tick, 1_500);
    };
    timer = setTimeout(tick, 1_500);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [id, router]);

  const pct = progress.pagesTotal > 0 ? Math.round((progress.pagesDone / progress.pagesTotal) * 100) : 0;
  return (
    <>
      <PageHeader title={`Scanning ${host}`}>This takes about 30 seconds. You can keep this page open or come back to this link later.</PageHeader>
      <Sheet>
        <div className="flex flex-col gap-3">
          <p aria-live="polite" className="text-sm tabular-nums">
            {progress.status === "queued" ? "Waiting for a free crawler…" : `Checked ${progress.pagesDone} of ${progress.pagesTotal || "…"} pages`}
          </p>
          <div role="progressbar" aria-label="Scan progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="h-1.5 overflow-hidden rounded-sm bg-sunken">
            <div className="h-full bg-ink transition-[width] duration-300 ease-out motion-reduce:transition-none" style={{ width: `${pct}%` }} />
          </div>
        </div>
      </Sheet>
    </>
  );
}
