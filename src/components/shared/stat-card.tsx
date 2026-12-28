import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type Tone = "violet" | "blue" | "emerald" | "amber" | "rose" | "cyan";

/** رنگ کارت و ترتیب ورود صرفاً نمایشی‌اند. */
export function StatCard({
  icon: Icon,
  value,
  label,
  tone = "violet",
  hint,
  className,
  index,
}: {
  icon: LucideIcon;
  value: ReactNode;
  label: string;
  tone?: Tone;
  hint?: ReactNode;
  className?: string;
  index?: number;
}) {
  return (
    <div
      data-tone={tone}
      style={index !== undefined ? ({ "--i": index } as React.CSSProperties) : undefined}
      className={cn("stat-card rise card-lift", className)}
    >
      <div className="stat-icon" aria-hidden="true">
        <Icon strokeWidth={2} />
      </div>
      <div className="stat-body min-w-0">
        <div className="stat-value">{value}</div>
        <div className="stat-label">{label}</div>
        {hint ? <div className="mt-1">{hint}</div> : null}
      </div>
    </div>
  );
}
