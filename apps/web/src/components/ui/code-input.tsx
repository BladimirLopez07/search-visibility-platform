"use client";
import { OTPInput, REGEXP_ONLY_DIGITS } from "input-otp";
import { cn } from "@/lib/cn";

/** Six boxed entry fields, like the code boxes on a printed form. */
export function CodeInput({ name, label, focusOnMount }: { name: string; label: string; focusOnMount?: boolean }) {
  return (
    <OTPInput
      name={name}
      maxLength={6}
      pattern={REGEXP_ONLY_DIGITS}
      // Focus moves here only after the person asks for a code, so it is expected, not a surprise.
      // eslint-disable-next-line jsx-a11y/no-autofocus
      autoFocus={focusOnMount}
      aria-label={label}
      containerClassName="group flex items-center gap-1.5"
      render={({ slots }) => (
        <>
          {slots.map((slot, i) => (
            <div
              key={i}
              className={cn(
                "relative flex h-13 w-11 items-center justify-center rounded-md border border-rule-strong bg-surface font-mono text-xl font-medium text-ink transition-[border-color,box-shadow] duration-150",
                i === 3 && "ml-2",
                slot.isActive && "border-accent shadow-[0_0_0_3px_var(--color-accent-wash)]",
              )}
            >
              {slot.char ?? ""}
              {slot.hasFakeCaret && (
                <span aria-hidden className="absolute h-6 w-px bg-accent animate-[caret-blink_1.1s_steps(1)_infinite]" />
              )}
            </div>
          ))}
        </>
      )}
    />
  );
}
