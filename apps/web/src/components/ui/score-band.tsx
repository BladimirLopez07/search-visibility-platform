import { cn } from "@/lib/cn";

/** The one score color system: fixed bands 0–49 / 50–79 / 80–100, always with a word. */
export function scoreBand(score: number) {
  if (score >= 80) return { word: "Good", className: "border-pass/25 bg-pass-wash text-pass" };
  if (score >= 50) return { word: "Needs work", className: "border-warn/25 bg-warn-wash text-warn" };
  return { word: "Poor", className: "border-fail/25 bg-fail-wash text-fail" };
}

export function ScoreBand({ label, score, detail }: { label: string; score: number; detail?: string }) {
  const band = scoreBand(score);
  return (
    <div className="flex flex-col gap-2">
      <span className="text-[13px] font-medium text-muted">{label}</span>
      <div className="flex flex-col items-start gap-1.5 sm:flex-row sm:items-baseline sm:gap-2">
        <span className="text-2xl font-semibold sm:text-3xl tracking-[-0.02em] tabular-nums">{score}</span>
        <span className={cn("inline-flex h-6 items-center rounded-sm border px-1.5 text-xs font-medium", band.className)}>{band.word}</span>
      </div>
      {detail && <span className="text-xs text-muted tabular-nums">{detail}</span>}
    </div>
  );
}
