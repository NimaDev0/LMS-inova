import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** حالت خالی با راهنمای اقدام اختیاری */
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col items-center justify-center gap-4 rounded-2xl border border-dashed border-border-strong bg-card px-panel py-10 text-center [overflow-wrap:anywhere]",
        className
      )}
    >
      <div className="icon-tile size-14 bg-brand-gradient-soft text-primary" aria-hidden="true">
        <Icon className="size-7" strokeWidth={1.9} />
      </div>
      <div className="max-w-full space-y-1.5">
        <p className="text-base font-bold text-foreground">{title}</p>
        {description ? (
          <p className="mx-auto max-w-sm text-sm leading-relaxed text-muted-foreground">
            {description}
          </p>
        ) : null}
      </div>
      {action ? <div className="max-w-full">{action}</div> : null}
    </div>
  );
}
