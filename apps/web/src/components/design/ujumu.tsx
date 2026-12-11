import * as React from "react";
import { cn } from "@/lib/utils";

export type UjumuTone = "success" | "info" | "review" | "blocked" | "neutral" | "iris";

type PanelProps = React.HTMLAttributes<HTMLDivElement> & {
  tint?: "none" | "mint" | "sea" | "sand" | "iris" | "rose";
  flush?: boolean;
};

/** Quiet, premium surface used across the secondary workspace screens. */
export function UjumuPanel({ className, tint = "none", flush = false, ...props }: PanelProps) {
  return (
    <div
      className={cn(
        "uj-panel",
        tint !== "none" && `uj-panel--tint-${tint}`,
        flush && "uj-panel--flush",
        className
      )}
      {...props}
    />
  );
}

export function UjumuPanelHeader({
  eyebrow,
  title,
  description,
  icon,
  action,
  className,
}: {
  eyebrow?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("uj-panel__header", className)}>
      <div className="uj-panel__heading">
        {icon ? (
          <span className="uj-panel__icon" aria-hidden="true">
            {icon}
          </span>
        ) : null}
        <div className="min-w-0">
          {eyebrow ? <p className="uj-eyebrow">{eyebrow}</p> : null}
          <h2 className="uj-panel__title">{title}</h2>
          {description ? <p className="uj-panel__description">{description}</p> : null}
        </div>
      </div>
      {action ? <div className="uj-panel__action">{action}</div> : null}
    </div>
  );
}

export function UjumuMetric({
  label,
  value,
  helper,
  icon,
  tone = "success",
  className,
}: {
  label: string;
  value: React.ReactNode;
  helper?: React.ReactNode;
  icon?: React.ReactNode;
  tone?: UjumuTone;
  className?: string;
}) {
  return (
    <div className={cn("uj-metric", className)}>
      <div className="uj-metric__top">
        <p className="uj-metric__label">{label}</p>
        {icon ? (
          <span className={cn("uj-metric__icon", `uj-metric__icon--${tone}`)} aria-hidden="true">
            {icon}
          </span>
        ) : null}
      </div>
      <p className="uj-metric__value">{value}</p>
      {helper ? <p className="uj-metric__helper">{helper}</p> : null}
    </div>
  );
}

export function UjumuPill({
  tone = "neutral",
  className,
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & { tone?: UjumuTone }) {
  return <span className={cn("uj-pill", `uj-pill--${tone}`, className)} {...props} />;
}

export function UjumuEmpty({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("uj-empty", className)}>
      {icon ? (
        <span className="uj-empty__icon" aria-hidden="true">
          {icon}
        </span>
      ) : null}
      <div className="uj-empty__copy">
        <p className="uj-empty__title">{title}</p>
        {description ? <p className="uj-empty__description">{description}</p> : null}
      </div>
      {action ? <div className="uj-empty__action">{action}</div> : null}
    </div>
  );
}

export function UjumuToolbar({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("uj-toolbar", className)} {...props} />;
}

export function UjumuSectionHeading({
  eyebrow,
  title,
  description,
  action,
  className,
}: {
  eyebrow?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("uj-section-heading", className)}>
      <div className="min-w-0">
        {eyebrow ? <p className="uj-eyebrow">{eyebrow}</p> : null}
        <h2 className="uj-section-heading__title">{title}</h2>
        {description ? <p className="uj-section-heading__description">{description}</p> : null}
      </div>
      {action ? <div className="uj-section-heading__action">{action}</div> : null}
    </div>
  );
}

export function UjumuTrustStrip({
  icon,
  title,
  children,
  tone = "info",
  className,
}: {
  icon?: React.ReactNode;
  title?: React.ReactNode;
  children: React.ReactNode;
  tone?: UjumuTone;
  className?: string;
}) {
  return (
    <div className={cn("uj-trust", `uj-trust--${tone}`, className)}>
      {icon ? (
        <span className="uj-trust__icon" aria-hidden="true">
          {icon}
        </span>
      ) : null}
      <div className="min-w-0">
        {title ? <p className="uj-trust__title">{title}</p> : null}
        <div className="uj-trust__body">{children}</div>
      </div>
    </div>
  );
}

export function UjumuProgress({ value, className }: { value: number; className?: string }) {
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div className={cn("uj-progress", className)} role="progressbar" aria-valuenow={Math.round(clamped)} aria-valuemin={0} aria-valuemax={100}>
      <span className="uj-progress__bar" style={{ width: `${clamped}%` }} />
    </div>
  );
}
