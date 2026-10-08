import { Ban, Check, CircleCheck, CircleDashed, CircleMinus, Clock, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";

type Tone = "pass" | "warn" | "fail" | "neutral";

const TONES: Record<Tone, { className: string; icon: LucideIcon }> = {
  pass: { className: "border-pass/25 bg-pass-wash text-pass", icon: CircleCheck },
  warn: { className: "border-warn/25 bg-warn-wash text-warn", icon: CircleDashed },
  fail: { className: "border-fail/25 bg-fail-wash text-fail", icon: Ban },
  neutral: { className: "border-rule-strong bg-sunken text-muted", icon: CircleMinus },
};

/** Status always carries an icon and a word, never color alone. */
export function StatusTag({ tone, mark, children }: { tone: Tone; mark?: "check" | "clock"; children: string }) {
  const { className, icon } = TONES[tone];
  const Icon = mark === "check" ? Check : mark === "clock" ? Clock : icon;
  return (
    <span className={cn("inline-flex h-6 items-center gap-1 rounded-sm border px-1.5 text-xs font-medium whitespace-nowrap", className)}>
      <Icon aria-hidden className="size-3.5" strokeWidth={2} />
      <span>{children}</span>
    </span>
  );
}
