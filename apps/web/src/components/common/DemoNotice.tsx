import { AlertTriangle, FlaskConical } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

interface DemoNoticeProps {
  title?: string;
  description?: string;
  className?: string;
  compact?: boolean;
}

export function DemoNotice({
  title = "Demonstration Data Active",
  description = "All balances, M-Pesa receipt codes, and reconciliation metrics shown below are synthetic demonstration records for UI preview only. Live backend persistence and reconciliation execution are scheduled for Milestones M1–M7.",
  className,
  compact = false,
}: DemoNoticeProps) {
  if (compact) {
    return (
      <div
        role="status"
        className={cn(
          "flex flex-wrap items-center gap-2 rounded-md border border-sky-200 bg-sky-50/80 dark:border-sky-900 dark:bg-sky-950/50 px-3 py-2 text-xs text-sky-900 dark:text-sky-200",
          className
        )}
      >
        <FlaskConical className="h-3.5 w-3.5 shrink-0 text-sky-700 dark:text-sky-300" aria-hidden="true" />
        <span className="font-medium">{title}:</span>
        <span className="text-sky-800 dark:text-sky-200">{description}</span>
      </div>
    );
  }

  return (
    <div
      role="status"
      className={cn(
        "flex items-start gap-3 rounded-lg border border-sky-200 bg-sky-50/80 dark:border-sky-900 dark:bg-sky-950/50 px-4 py-3 text-sky-950 dark:text-sky-100",
        className
      )}
    >
      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-sky-100 text-sky-700 dark:bg-sky-900 dark:text-sky-300 dark:text-sky-300">
        <AlertTriangle className="h-4 w-4" aria-hidden="true" />
      </div>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-sky-900 dark:text-sky-200">
            {title}
          </p>
          <Badge variant="demo" className="text-[10px] font-semibold uppercase">
            Synthetic Preview
          </Badge>
        </div>
        <p className="text-xs leading-relaxed text-sky-800 dark:text-sky-200">{description}</p>
      </div>
    </div>
  );
}
