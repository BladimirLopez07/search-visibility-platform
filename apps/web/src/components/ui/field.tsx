import type { InputHTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/cn";

type FieldProps = InputHTMLAttributes<HTMLInputElement> & { id: string; label: string; hint?: ReactNode; error?: string };

export const inputClass =
  "h-10 w-full rounded-md border border-rule-strong bg-surface px-3 text-sm text-ink placeholder:text-muted/80 transition-[border-color,box-shadow] duration-150 hover:border-ink/40 focus:border-accent focus:shadow-[0_0_0_3px_var(--color-accent-wash)] focus:outline-none aria-invalid:border-fail disabled:cursor-not-allowed disabled:bg-sunken disabled:text-muted";

export function Field({ id, label, hint, error, className, ...input }: FieldProps) {
  const describedBy = [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[13px] font-medium text-ink">{label}</label>
      <input id={id} aria-invalid={error ? true : undefined} aria-describedby={describedBy} className={cn(inputClass, className)} {...input} />
      {hint && <p id={`${id}-hint`} className="text-xs text-muted">{hint}</p>}
      {error && <p id={`${id}-error`} className="text-xs font-medium text-fail">{error}</p>}
    </div>
  );
}
