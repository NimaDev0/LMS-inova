import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** حالت خالی — سطح فرو‌رفته با آیکون رنگی و راهنمای اقدام */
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
        "neu-inset flex flex-col items-center justify-center gap-3 rounded-2xl px-6 py-12 text-center",
        className
      )}
    >
      <div
        className="icon-tile size-14 rounded-2xl bg-[linear-gradient(140deg,#8f74ff,#4d8dff)] text-white"
        aria-hidden="true"
      >
        <Icon className="size-7" strokeWidth={1.9} />
      </div>
      <div className="space-y-1">
        <p className="font-bold text-foreground">{title}</p>
        {description ? (
          <p className="mx-auto max-w-sm text-sm leading-relaxed text-muted-foreground">
            {description}
          </p>
        ) : null}
      </div>
      {action ? <div className="mt-1">{action}</div> : null}
    </div>
  );
}
