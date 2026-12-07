import { cn } from "../utils";

interface StatusDotProps {
  status: "up" | "down" | "degraded" | "disabled" | string;
  pulse?: boolean;
  className?: string;
}

const colors: Record<string, string> = {
  up: "bg-success",
  down: "bg-danger",
  degraded: "bg-warning",
  disabled: "bg-muted",
};

export function StatusDot({ status, pulse, className }: StatusDotProps) {
  return (
    <span className={cn("relative flex h-2 w-2", className)}>
      {pulse && (
        <span
          className={cn(
            "absolute inline-flex h-full w-full animate-ping rounded-full opacity-60",
            colors[status] ?? "bg-muted",
          )}
        />
      )}
      <span
        className={cn("relative inline-flex h-2 w-2 rounded-full", colors[status] ?? "bg-muted")}
      />
    </span>
  );
}
