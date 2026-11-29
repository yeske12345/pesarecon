import * as React from "react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface StatCardProps {
  label: string;
  value: string;
  helper?: string;
  icon?: React.ReactNode;
  tone?: "default" | "success" | "warning" | "danger";
  tag?: string;
}

const toneRing: Record<NonNullable<StatCardProps["tone"]>, string> = {
  default: "bg-[#e7f7ed] text-[#08743f]",
  success: "bg-emerald-50 text-emerald-700",
  warning: "bg-amber-50 text-amber-700",
  danger: "bg-rose-50 text-rose-700",
};

export function StatCard({
  label,
  value,
  helper,
  icon,
  tone = "default",
  tag,
}: StatCardProps) {
  return (
    <Card className="group relative overflow-hidden transition-all duration-200 hover:-translate-y-0.5 hover:border-[#b9d9c4] hover:shadow-[0_8px_22px_rgba(23,40,32,0.07)]">
      <CardContent className="relative p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2">
              <p className="text-xs font-medium text-muted-foreground">{label}</p>
              {tag ? (
                <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-medium text-sky-700 border border-sky-200">
                  {tag}
                </span>
              ) : null}
            </div>
            <p className="font-financial text-[23px] font-semibold tracking-[-0.04em] text-[#172820] sm:text-[26px]">
              {value}
            </p>
          </div>
          {icon ? (
            <div
              className={cn(
                "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ring-1 ring-inset ring-black/[0.025]",
                toneRing[tone]
              )}
              aria-hidden="true"
            >
              {icon}
            </div>
          ) : null}
        </div>
        {helper ? (
          <p className="mt-2.5 text-xs text-muted-foreground">{helper}</p>
        ) : null}
      </CardContent>
    </Card>
  );
}
