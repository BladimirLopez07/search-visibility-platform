import { cva, type VariantProps } from "class-variance-authority";
import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

export const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-md font-medium whitespace-nowrap transition-[background-color,border-color,color] duration-150 ease-out disabled:cursor-not-allowed disabled:opacity-55",
  {
    variants: {
      intent: {
        primary: "bg-accent text-accent-ink hover:bg-accent-hover",
        secondary: "border border-rule-strong bg-surface text-ink hover:border-ink/40 hover:bg-sunken",
        danger: "bg-fail text-white hover:brightness-95",
        ghost: "text-ink hover:bg-sunken",
      },
      size: { sm: "h-8 px-3 text-[13px]", md: "h-10 px-4 text-sm", lg: "h-12 px-5 text-[15px]" },
    },
    defaultVariants: { intent: "primary", size: "md" },
  },
);

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof buttonVariants>;

export function Button({ className, intent, size, type = "button", ...props }: ButtonProps) {
  return <button type={type} className={cn(buttonVariants({ intent, size }), className)} {...props} />;
}
