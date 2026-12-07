import type { HTMLAttributes } from "react";
import { cn } from "../../utils";

type Variant = "default" | "success" | "warning" | "danger" | "info" | "outline";

const variants: Record<Variant, string> = {
  default: "bg-elevated text-muted border-border",
  success: "bg-success/10 text-success border-success/30",
  warning: "bg-warning/10 text-warning border-warning/30",
  danger: "bg-danger/10 text-danger border-danger/30",
  info: "bg-primary/10 text-primary border-primary/30",
  outline: "bg-transparent text-muted border-border",
};

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: Variant;
}

export function Badge({ className, variant = "default", ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium leading-4",
        variants[variant],
        className,
      )}
      {...props}
    />
  );
}
