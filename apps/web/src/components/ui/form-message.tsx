export function FormMessage({ tone = "error", children }: { tone?: "error" | "info"; children?: string }) {
  if (!children) return null;
  return (
    <p role={tone === "error" ? "alert" : "status"} className={tone === "error" ? "text-sm text-fail" : "text-sm text-muted"}>
      {children}
    </p>
  );
}
