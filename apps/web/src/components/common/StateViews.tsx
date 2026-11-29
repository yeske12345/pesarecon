import * as React from "react";
import { Link } from "react-router-dom";
import { AlertCircle, Inbox, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface LoadingStateProps {
  label?: string;
  className?: string;
}

export function LoadingState({
  label = "Loading financial records...",
  className,
}: LoadingStateProps) {
  return (
    <Card
      role="status"
      aria-live="polite"
      className={cn("border-dashed", className)}
    >
      <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
        <Loader2 className="h-6 w-6 animate-spin text-primary" aria-hidden="true" />
        <p className="text-sm font-medium text-muted-foreground">{label}</p>
      </CardContent>
    </Card>
  );
}

interface EmptyStateProps {
  title: string;
  description: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}

export function EmptyState({
  title,
  description,
  icon,
  action,
  className,
}: EmptyStateProps) {
  return (
    <Card className={cn("border-dashed", className)}>
      <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
        <div className="flex h-11 w-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
          {icon ?? <Inbox className="h-5 w-5" aria-hidden="true" />}
        </div>
        <div className="max-w-md space-y-1">
          <h3 className="text-sm font-semibold text-foreground">{title}</h3>
          <p className="text-xs leading-relaxed text-muted-foreground">{description}</p>
        </div>
        {action ? <div className="pt-1">{action}</div> : null}
      </CardContent>
    </Card>
  );
}

interface ErrorStateProps {
  title?: string;
  description?: string;
  onRetry?: () => void;
  className?: string;
}

export function BusinessRequiredState({
  title = "Add your first client business",
  description = "This area works with records belonging to a client business. Add a client business first, then return here.",
}: { title?: string; description?: string }) {
  return (
    <EmptyState
      title={title}
      description={description}
      icon={<Inbox className="h-5 w-5" aria-hidden="true" />}
      action={(
        <Button asChild size="sm">
          <Link to="/businesses">Go to Client Businesses</Link>
        </Button>
      )}
    />
  );
}

export function ErrorState({
  title = "Unable to load view data",
  description = "An unexpected error occurred while retrieving records. No financial records were modified.",
  onRetry,
  className,
}: ErrorStateProps) {
  return (
    <Card className={cn("border-rose-200 bg-rose-50/40 dark:border-rose-900 dark:bg-rose-950/30", className)} role="alert">
      <CardContent className="flex flex-col items-center justify-center gap-3 py-10 text-center">
        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300">
          <AlertCircle className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="max-w-md space-y-1">
          <h3 className="text-sm font-semibold text-rose-950 dark:text-rose-100">{title}</h3>
          <p className="text-xs leading-relaxed text-rose-800 dark:text-rose-200">{description}</p>
        </div>
        {onRetry ? (
          <Button variant="outline" size="sm" onClick={onRetry}>
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}
