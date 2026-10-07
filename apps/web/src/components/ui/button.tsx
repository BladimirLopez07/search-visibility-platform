import { cva, type VariantProps } from "class-variance-authority";
import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 rounded-md font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60",
  {
    variants: {
      intent: {
        primary: "bg-accent text-accent-ink hover:brightness-110",
        secondary: "border border-rule bg-surface text-ink hover:bg-ground",
        danger: "bg-fail text-white hover:brightness-110",
        ghost: "text-ink hover:bg-ground",
      },
      size: { sm: "h-8 px-3 text-sm", md: "h-10 px-4 text-sm", lg: "h-11 px-5 text-base" },
    },
    defaultVariants: { intent: "primary", size: "md" },
  },
);

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof buttonVariants>;

export function Button({ className, intent, size, type = "button", ...props }: ButtonProps) {
  return <button type={type} className={cn(buttonVariants({ intent, size }), className)} {...props} />;
}
