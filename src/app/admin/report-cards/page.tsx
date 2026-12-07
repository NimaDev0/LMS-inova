import type { Metadata } from "next";
import Link from "next/link";
import { GraduationCap, Search, Users } from "lucide-react";
import { requireAdmin } from "@/lib/guards";
import { searchReportCardStudents } from "@/lib/report-card";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/shared/empty-state";
import { faNumber } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "کارنامه هنرجویان" };

export default async function AdminReportCardsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string }>;
}) {
  await requireAdmin();
  const { q, page } = await searchParams;
  const query = (q ?? "").trim();
  const pageNumber = Number(page) > 0 ? Number(page) : 1;

  const result = await searchReportCardStudents({ query, page: pageNumber });
  const totalPages = Math.max(1, Math.ceil(result.total / result.pageSize));

  const buildHref = (nextPage: number) => {
    const params = new URLSearchParams();
    if (query) params.set("q", query);
    if (nextPage > 1) params.set("page", String(nextPage));
    const search = params.toString();
    return `/admin/report-cards${search ? `?${search}` : ""}`;
  };

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="flex items-center gap-2 text-2xl font-extrabold text-foreground">
          <GraduationCap className="size-6 text-violet-500" />
          کارنامه هنرجویان
        </h1>
        <p className="text-sm text-muted-foreground">
          جست‌وجوی هنرجو و مشاهده کارنامه کلی و اختصاصی هر دوره؛ جست‌وجو سمت سرور انجام
          می‌شود.
        </p>
      </header>

      <Card variant="plain">
        <CardContent className="pt-5">
          <form method="get" className="flex flex-wrap items-end gap-2" role="search">
            <label className="flex min-w-0 flex-1 flex-col gap-1 text-[11px] font-bold text-muted-foreground">
              جست‌وجو با نام یا نام کاربری
              <input
                type="search"
                name="q"
                defaultValue={query}
                placeholder="مثلاً: محمدی یا student01"
                className="h-10 w-full rounded-xl border border-border bg-card px-3 text-sm font-medium text-foreground outline-none transition-colors focus-visible:border-primary/50 focus-visible:ring-2 focus-visible:ring-ring/40"
              />
            </label>
            <Button type="submit" variant="gradient">
              <Search />
              جست‌وجو
            </Button>
            {query ? (
              <Button asChild variant="ghost">
                <Link href="/admin/report-cards">پاک‌کردن</Link>
              </Button>
            ) : null}
          </form>
        </CardContent>
      </Card>

      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-bold text-foreground">
            <Users className="size-4 text-violet-500" />
            {query ? `نتایج جست‌وجوی «${query}»` : "هنرجویان"}
          </h2>
          <span className="text-[11px] font-semibold text-muted-foreground">
            {faNumber(result.total)} هنرجو
          </span>
        </div>

        {result.rows.length === 0 ? (
          <EmptyState
            icon={GraduationCap}
            title="هنرجویی یافت نشد"
            description="عبارت جست‌وجو را تغییر دهید یا بخش جست‌وجو را پاک کنید."
          />
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {result.rows.map((student) => (
              <li key={student.id}>
                <Link
                  href={`/admin/report-cards/${student.id}`}
                  className="group flex h-full items-center gap-3 rounded-2xl border border-border bg-card p-4 transition-[border-color,box-shadow] hover:border-primary/40 hover:shadow-soft"
                >
                  <span
                    aria-hidden="true"
                    className="icon-tile size-10 shrink-0 rounded-xl bg-[linear-gradient(140deg,#8f74ff,#4d8dff)] text-white"
                  >
                    <GraduationCap className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold text-foreground">
                      {student.fullName}
                    </span>
                    <span className="block truncate text-[11px] text-muted-foreground">
                      {student.username} · {faNumber(student.courseCount)} دوره
                    </span>
                  </span>
                  {!student.isActive ? (
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-500">
                      غیرفعال
                    </span>
                  ) : null}
                </Link>
              </li>
            ))}
          </ul>
        )}

        {totalPages > 1 ? (
          <nav className="flex items-center justify-between gap-2 pt-2" aria-label="صفحه‌بندی">
            <Button asChild variant="outline" size="sm" disabled={pageNumber <= 1}>
              <Link href={buildHref(Math.max(1, pageNumber - 1))}>صفحه قبل</Link>
            </Button>
            <span className="text-[11px] font-semibold text-muted-foreground">
              صفحه {faNumber(Math.min(pageNumber, totalPages))} از {faNumber(totalPages)}
            </span>
            <Button asChild variant="outline" size="sm" disabled={pageNumber >= totalPages}>
              <Link href={buildHref(Math.min(totalPages, pageNumber + 1))}>صفحه بعد</Link>
            </Button>
          </nav>
        ) : null}
      </section>
    </div>
  );
}
