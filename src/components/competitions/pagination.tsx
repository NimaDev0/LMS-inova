import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { faNumber } from "@/lib/utils";

/**
 * صفحه‌بندی فهرست مسابقات (سمت سرور).
 * فیلترها و جست‌وجوی فعلی در همه لینک‌ها حفظ می‌شوند و ترتیب صفحه ثابت است.
 */
export function CompetitionPagination({
  basePath,
  query,
  page,
  totalPages,
  total,
  pageSize,
  label = "مسابقه",
}: {
  basePath: string;
  query: Record<string, string | undefined>;
  page: number;
  totalPages: number;
  total: number;
  pageSize: number;
  label?: string;
}) {
  if (total === 0) return null;

  const hrefFor = (target: number) => {
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value && key !== "page") search.set(key, value);
    }
    if (target > 1) search.set("page", String(target));
    const searchString = search.toString();
    return searchString ? `${basePath}?${searchString}` : basePath;
  };

  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);

  return (
    <nav
      aria-label="صفحه‌بندی مسابقات"
      className="neu-inset flex flex-wrap items-center justify-between gap-3 rounded-2xl p-3"
    >
      <p className="text-[11px] font-semibold text-muted-foreground">
        صفحه {faNumber(page)} از {faNumber(totalPages)} — نمایش {faNumber(from)} تا {faNumber(to)} از{" "}
        {faNumber(total)} {label}
      </p>
      <div className="flex items-center gap-2">
        {page > 1 ? (
          <Button asChild size="sm" variant="outline">
            <Link href={hrefFor(page - 1)} rel="prev">
              <ChevronRight />
              قبلی
            </Link>
          </Button>
        ) : (
          <Button size="sm" variant="outline" disabled>
            <ChevronRight />
            قبلی
          </Button>
        )}
        {page < totalPages ? (
          <Button asChild size="sm" variant="outline">
            <Link href={hrefFor(page + 1)} rel="next">
              بعدی
              <ChevronLeft />
            </Link>
          </Button>
        ) : (
          <Button size="sm" variant="outline" disabled>
            بعدی
            <ChevronLeft />
          </Button>
        )}
      </div>
    </nav>
  );
}
