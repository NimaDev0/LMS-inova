import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { serverPageHref } from "@/lib/pagination";
import { cn, faNumber } from "@/lib/utils";

/**
 * آپدیت ۱۸ — ناوبری صفحه‌بندی سمت سرور
 *
 * فقط لینک می‌سازد؛ داده هر صفحه در خود صفحه با `skip/take` از دیتابیس خوانده
 * می‌شود. همه فیلترها و جست‌وجوی فعلی در لینک‌ها حفظ می‌شوند.
 */
export function ServerPagination({
  basePath,
  params,
  page,
  totalPages,
  total,
  pageSize,
  pageParam = "page",
  itemLabel = "مورد",
  ariaLabel = "صفحه‌بندی",
}: {
  basePath: string;
  params: Record<string, string | undefined | null>;
  page: number;
  totalPages: number;
  total: number;
  pageSize: number;
  pageParam?: string;
  itemLabel?: string;
  ariaLabel?: string;
}) {
  if (totalPages <= 1) return null;

  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);

  const visible = new Set<number>([1, totalPages, page - 1, page, page + 1]);
  const items: (number | "gap")[] = [];
  for (let index = 1; index <= totalPages; index++) {
    if (visible.has(index)) items.push(index);
    else if (items[items.length - 1] !== "gap") items.push("gap");
  }

  const stepClass =
    "flex size-9 items-center justify-center rounded-lg border px-2 text-xs font-bold transition-colors";
  const href = (target: number) => serverPageHref(basePath, params, target, pageParam);

  return (
    <nav
      className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 px-4 py-3"
      aria-label={ariaLabel}
    >
      <p className="text-[11px] font-semibold text-slate-500">
        نمایش {faNumber(from)} تا {faNumber(to)} از {faNumber(total)} {itemLabel} — صفحه{" "}
        {faNumber(page)} از {faNumber(totalPages)}
      </p>
      <div className="flex flex-wrap items-center gap-1">
        {page > 1 ? (
          <Link
            href={href(page - 1)}
            className={cn(
              stepClass,
              "border-border bg-card text-slate-700 hover:border-violet-300 hover:text-violet-600"
            )}
            aria-label="صفحه قبل"
            rel="prev"
          >
            <ChevronRight className="size-4" aria-hidden="true" />
          </Link>
        ) : (
          <span
            className={cn(stepClass, "border-border/60 bg-slate-50 text-slate-300")}
            aria-disabled="true"
          >
            <ChevronRight className="size-4" aria-hidden="true" />
          </span>
        )}

        {items.map((item, index) =>
          item === "gap" ? (
            <span key={`gap-${index}`} className="px-1 text-xs text-slate-400" aria-hidden="true">
              …
            </span>
          ) : (
            <Link
              key={item}
              href={href(item)}
              aria-current={item === page ? "page" : undefined}
              aria-label={`صفحه ${faNumber(item)}`}
              className={cn(
                stepClass,
                item === page
                  ? "border-transparent bg-violet-600 text-white shadow-sm"
                  : "border-border bg-card text-slate-700 hover:border-violet-300 hover:text-violet-600"
              )}
            >
              {faNumber(item)}
            </Link>
          )
        )}

        {page < totalPages ? (
          <Link
            href={href(page + 1)}
            className={cn(
              stepClass,
              "border-border bg-card text-slate-700 hover:border-violet-300 hover:text-violet-600"
            )}
            aria-label="صفحه بعد"
            rel="next"
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
          </Link>
        ) : (
          <span
            className={cn(stepClass, "border-border/60 bg-slate-50 text-slate-300")}
            aria-disabled="true"
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
          </span>
        )}
      </div>
    </nav>
  );
}
