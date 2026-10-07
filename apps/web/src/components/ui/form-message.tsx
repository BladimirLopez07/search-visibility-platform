import { CircleAlert, Info } from "lucide-react";

export function FormMessage({ tone = "error", children }: { tone?: "error" | "info"; children?: string }) {
  if (!children) return null;
  const Icon = tone === "error" ? CircleAlert : Info;
  return (
    <p role={tone === "error" ? "alert" : "status"} className={tone === "error" ? "flex items-start gap-1.5 text-sm font-medium text-fail" : "flex items-start gap-1.5 text-sm text-muted"}>
      <Icon aria-hidden className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} />
      <span className="[overflow-wrap:anywhere]">{children}</span>
    </p>
  );
}
