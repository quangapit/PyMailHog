import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "./ui/button";
import { formatNumber } from "../utils";

interface PaginationProps {
  start: number;
  limit: number;
  total: number;
  onPageChange: (start: number) => void;
}

export function Pagination({ start, limit, total, onPageChange }: PaginationProps) {
  const page = Math.floor(start / limit) + 1;
  const pages = Math.max(1, Math.ceil(total / limit));
  const from = total === 0 ? 0 : start + 1;
  const to = Math.min(start + limit, total);

  return (
    <div className="flex flex-col items-center justify-between gap-3 border-t border-border px-4 py-3 sm:flex-row">
      <p className="text-xs text-muted">
        Showing <span className="text-foreground">{formatNumber(from)}</span>–
        <span className="text-foreground">{formatNumber(to)}</span> of{" "}
        <span className="text-foreground">{formatNumber(total)}</span>
      </p>
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={start <= 0}
          onClick={() => onPageChange(Math.max(0, start - limit))}
        >
          <ChevronLeft className="h-3.5 w-3.5" /> Previous
        </Button>
        <span className="px-1 text-xs text-muted">
          {page} / {pages}
        </span>
        <Button
          variant="outline"
          size="sm"
          disabled={start + limit >= total}
          onClick={() => onPageChange(start + limit)}
        >
          Next <ChevronRight className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
}
