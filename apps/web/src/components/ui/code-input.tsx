"use client";
import { OTPInput, REGEXP_ONLY_DIGITS } from "input-otp";
import { cn } from "@/lib/cn";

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
      containerClassName="flex gap-2"
      render={({ slots }) => (
        <>
          {slots.map((slot, i) => (
            <div
              key={i}
              className={cn(
                "flex h-12 w-10 items-center justify-center rounded-md border border-rule bg-surface text-lg font-semibold tabular-nums",
                slot.isActive && "border-accent ring-2 ring-accent/30",
              )}
            >
              {slot.char ?? ""}
            </div>
          ))}
        </>
      )}
    />
  );
}
