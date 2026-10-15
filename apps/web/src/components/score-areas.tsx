const AREAS = [
  { name: "SEO", text: "Classic search: titles, links, structure, speed." },
  { name: "AEO", text: "Answer engines: questions answered first, clean schema." },
  { name: "GEO", text: "AI search: crawler access, entity clarity, citable facts." },
];

/** What SEO, AEO, and GEO each cover: a ruled three-column row (stacked below sm). */
export function ScoreAreas() {
  return (
    <dl className="grid border-t border-rule sm:grid-cols-3">
      {AREAS.map((s) => (
        <div key={s.name} className="flex flex-col gap-1 border-b border-rule py-4 sm:border-b-0 sm:py-5 sm:pr-6 sm:not-first:border-l sm:not-first:pl-6">
          <dt className="text-sm font-semibold text-ink">{s.name}</dt>
          <dd className="text-sm text-muted">{s.text}</dd>
        </div>
      ))}
    </dl>
  );
}
