import { cn } from "@/lib/utils";

/** اسکلت ردیف‌های جلسه — هنگام تغییر گروه یا بارگذاری بیشتر */
export function SessionListSkeleton({
  rows = 3,
  className,
}: {
  rows?: number;
  className?: string;
}) {
  return (
    <div className={cn("space-y-3", className)} aria-hidden="true">
      {Array.from({ length: rows }).map((_, index) => (
        <div
          key={index}
          className="flex animate-pulse items-center gap-4 rounded-xl border border-border bg-card p-4"
        >
          <span className="size-11 shrink-0 rounded-xl bg-muted" />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="h-3.5 w-2/3 rounded-full bg-muted" />
            <div className="h-3 w-1/3 rounded-full bg-muted/70" />
          </div>
          <span className="hidden h-8 w-20 rounded-lg bg-muted sm:block" />
        </div>
      ))}
    </div>
  );
}

/** اسکلت کامل صفحه جلسات گروه‌محور — برای loading.tsx */
export function SessionPageSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="در حال بارگذاری جلسات">
      <div className="space-y-2">
        <div className="h-3 w-40 animate-pulse rounded-full bg-muted" />
        <div className="h-7 w-56 animate-pulse rounded-full bg-muted" />
        <div className="h-3.5 w-72 max-w-full animate-pulse rounded-full bg-muted/70" />
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 3 }).map((_, index) => (
          <div
            key={index}
            className="h-32 animate-pulse rounded-2xl border border-border bg-card"
          />
        ))}
      </div>

      <div className="space-y-3">
        <div className="h-5 w-44 animate-pulse rounded-full bg-muted" />
        <SessionListSkeleton rows={3} />
      </div>
    </div>
  );
}
