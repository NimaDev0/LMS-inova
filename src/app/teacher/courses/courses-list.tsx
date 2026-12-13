"use client";

import * as React from "react";
import Link from "next/link";
import { BookOpen, ChevronLeft, Layers, Users } from "lucide-react";
import { ActiveBadge } from "@/components/shared/status-badges";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadMoreButton } from "@/components/shared/load-more-button";
import { loadMoreTeacherCoursesAction } from "@/actions/course-listing";
import type { CourseChunk, CourseListRow } from "@/lib/course-listing-types";
import { excerpt, faNumber } from "@/lib/utils";

/**
 * آپدیت ۲۰ — فهرست دوره‌های مدرس
 *
 * بار اول ۶ دوره و هر کلیک ۶ دوره بعدی؛ فقط دوره‌های تخصیص‌یافته به همین مدرس
 * (فیلتر در لودر سمت سرور اعمال می‌شود، نه در کلاینت).
 */
export function TeacherCoursesList({ initial }: { initial: CourseChunk<CourseListRow> }) {
  const [rows, setRows] = React.useState<CourseListRow[]>(initial.rows);
  const [total, setTotal] = React.useState(initial.total);
  const [nextOffset, setNextOffset] = React.useState<number | null>(initial.nextOffset);
  const [error, setError] = React.useState<string | null>(null);
  const [loadingMore, startLoadMore] = React.useTransition();

  React.useEffect(() => {
    setRows(initial.rows);
    setTotal(initial.total);
    setNextOffset(initial.nextOffset);
    setError(null);
  }, [initial.rows, initial.total, initial.nextOffset]);

  function loadMore() {
    if (nextOffset === null || loadingMore) return;
    setError(null);
    startLoadMore(async () => {
      const chunk = await loadMoreTeacherCoursesAction(nextOffset);
      if (chunk.error) {
        setError(chunk.error);
        return;
      }
      setRows((prev) => {
        const seen = new Set(prev.map((row) => row.id));
        const additions = chunk.rows.filter((row) => !seen.has(row.id));
        return additions.length > 0 ? [...prev, ...additions] : prev;
      });
      setTotal(chunk.total);
      setNextOffset(chunk.nextOffset);
    });
  }

  if (total === 0) {
    return (
      <EmptyState
        icon={BookOpen}
        title="هنوز دوره‌ای به شما تخصیص نیافته است"
        description="به‌محض تخصیص دوره از طرف مدیریت، این‌جا نمایش داده می‌شود."
      />
    );
  }

  return (
    <div className="space-y-3">
      <ul className="space-y-3">
        {rows.map((course) => (
          <li key={course.id}>
            <Link
              href={`/teacher/courses/${course.id}`}
              className="group flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-card p-4 shadow-soft transition-all hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-soft-lg sm:flex-row sm:items-center sm:gap-4 sm:p-5"
            >
              <div className="flex min-w-0 flex-1 items-start gap-3 sm:items-center sm:gap-4">
                <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-gradient text-white sm:size-12">
                  <BookOpen className="size-5 sm:size-6" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="min-w-0 break-words text-[15px] font-bold leading-snug text-foreground sm:text-base">
                      {course.title}
                    </h2>
                    {course.groupCodes.map((code) => (
                      <span
                        key={code}
                        className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700"
                      >
                        {code}
                      </span>
                    ))}
                    <ActiveBadge isActive={course.isActive} />
                  </div>
                  {course.description ? (
                    <p className="mt-1 line-clamp-3 break-words text-[13px] leading-relaxed text-muted-foreground sm:line-clamp-2 sm:text-sm">
                      {excerpt(course.description, 180)}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 border-t border-border/70 pt-3 sm:shrink-0 sm:border-0 sm:pt-0">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-semibold text-muted-foreground">
                  <span className="flex items-center gap-1.5">
                    <Layers className="size-4 text-primary" aria-hidden="true" />
                    {faNumber(course.sessionCount)} جلسه
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Users className="size-4 text-info" aria-hidden="true" />
                    {faNumber(course.enrollmentCount)} هنرجو
                  </span>
                </div>
                <ChevronLeft
                  className="size-5 shrink-0 text-border-strong transition-all group-hover:-translate-x-1 group-hover:text-primary"
                  aria-hidden="true"
                />
              </div>
            </Link>
          </li>
        ))}
      </ul>

      {nextOffset !== null ? (
        <LoadMoreButton
          loaded={rows.length}
          total={total}
          loading={loadingMore}
          onClick={loadMore}
          error={error}
          label="بارگذاری دوره‌های بیشتر"
        />
      ) : null}

      {error && nextOffset === null ? (
        <p className="text-center text-[11px] font-semibold text-red-600" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
