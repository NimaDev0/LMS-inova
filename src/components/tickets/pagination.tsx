import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn, faNumber } from "@/lib/utils";
import { pageHref } from "@/lib/ticket-inbox";

/**
 * آپدیت ۱۴ — صفحه‌بندی سمت سرور پیام‌ها
 * فقط آدرس‌ها را می‌سازد؛ داده در خود صفحه با skip/take خوانده می‌شود.
 */
export function TicketPagination({
  basePath,
  filterQuery,
  page,
  totalPages,
  total,
  pageSize,
}: {
  basePath: string;
  filterQuery: string;
  page: number;
  totalPages: number;
  total: number;
  pageSize: number;
}) {
  if (totalPages <= 1) return null;

  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);

  const visible = new Set<number>([1, totalPages, page - 1, page, page + 1]);
  const items: (number | "gap")[] = [];
  for (let index = 1; index <= totalPages; index++) {
    if (visible.has(index)) {
      items.push(index);
    } else if (items[items.length - 1] !== "gap") {
      items.push("gap");
    }
  }

  const stepClass =
    "flex h-9 min-w-9 items-center justify-center rounded-lg border px-2 text-xs font-bold transition-colors";

  return (
    <nav
      className="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 pt-4"
      aria-label="صفحه‌بندی پیام‌ها"
    >
      <p className="text-[11px] font-semibold text-muted-foreground">
        نمایش {faNumber(from)} تا {faNumber(to)} از {faNumber(total)} پیام
      </p>

      <div className="flex flex-wrap items-center gap-1">
        {page > 1 ? (
          <Link
            href={pageHref(basePath, filterQuery, page - 1)}
            className={cn(stepClass, "border-border bg-card text-foreground hover:border-primary/40 hover:text-primary")}
            aria-label="صفحه قبل"
          >
            <ChevronRight className="size-4" aria-hidden="true" />
          </Link>
        ) : (
          <span className={cn(stepClass, "border-border/60 bg-surface-inset text-muted-foreground/50")} aria-disabled="true">
            <ChevronRight className="size-4" aria-hidden="true" />
          </span>
        )}

        {items.map((item, index) =>
          item === "gap" ? (
            <span key={`gap-${index}`} className="px-1 text-xs text-muted-foreground" aria-hidden="true">
              …
            </span>
          ) : (
            <Link
              key={item}
              href={pageHref(basePath, filterQuery, item)}
              aria-current={item === page ? "page" : undefined}
              aria-label={`صفحه ${faNumber(item)}`}
              className={cn(
                stepClass,
                item === page
                  ? "border-transparent bg-brand-gradient text-white shadow-sm"
                  : "border-border bg-card text-foreground hover:border-primary/40 hover:text-primary"
              )}
            >
              {faNumber(item)}
            </Link>
          )
        )}

        {page < totalPages ? (
          <Link
            href={pageHref(basePath, filterQuery, page + 1)}
            className={cn(stepClass, "border-border bg-card text-foreground hover:border-primary/40 hover:text-primary")}
            aria-label="صفحه بعد"
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
          </Link>
        ) : (
          <span className={cn(stepClass, "border-border/60 bg-surface-inset text-muted-foreground/50")} aria-disabled="true">
            <ChevronLeft className="size-4" aria-hidden="true" />
          </span>
        )}
      </div>
    </nav>
  );
}
