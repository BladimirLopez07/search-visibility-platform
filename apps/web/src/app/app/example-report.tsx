import { ScoreBand } from "@/components/ui/score-band";
import { StatusTag } from "@/components/ui/status-tag";

// Sample data only: shows the shape of a report before scanning ships. Labelled "Example" everywhere.
const SCORES = [
  { label: "SEO", score: 82, detail: "14 passed · 2 failed" },
  { label: "AEO", score: 61, detail: "7 passed · 4 failed" },
  { label: "GEO", score: 54, detail: "6 passed · 3 failed · 1 emerging" },
];

const FINDINGS = [
  { tone: "fail", status: "Failed", area: "GEO", title: "AI crawlers are blocked in robots.txt", fix: "Allow GPTBot and PerplexityBot so AI search can read your pages." },
  { tone: "neutral", status: "Emerging", area: "GEO", title: "No llms.txt file", fix: "Publish a short llms.txt that points AI tools to your key pages." },
  { tone: "fail", status: "Failed", area: "AEO", title: "Service pages don't answer the question first", fix: "Open each service page with a two-sentence answer, then the detail." },
] as const;

export function ExampleReport() {
  return (
    <section aria-labelledby="example-heading" className="rounded-md border border-dashed border-rule-strong bg-surface">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-rule px-5 py-3">
        <div className="flex items-center gap-3">
          <h2 id="example-heading" className="text-[15px] font-semibold">What a scan returns</h2>
          <StatusTag tone="neutral">Example</StatusTag>
        </div>
        <span className="text-sm text-muted">example-plumbing.com · sample data</span>
      </header>
      <div className="grid grid-cols-3 gap-4 border-b border-rule px-5 py-5 sm:gap-5">
        {SCORES.map((s) => <ScoreBand key={s.label} {...s} />)}
      </div>
      <ul>
        {FINDINGS.map((f) => (
          <li key={f.title} className="grid gap-x-4 gap-y-1 border-b border-rule px-5 py-3.5 last:border-0 sm:grid-cols-[7.5rem_1fr]">
            <div className="flex items-center gap-2">
              <StatusTag tone={f.tone}>{f.status}</StatusTag>
              <span className="text-xs font-medium text-muted">{f.area}</span>
            </div>
            <div className="flex flex-col gap-0.5">
              <p className="text-sm font-medium">{f.title}</p>
              <p className="text-sm text-muted">Fix: {f.fix}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
