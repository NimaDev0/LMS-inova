"use client";

import * as React from "react";
import Link from "next/link";
import { BookOpen, ChevronLeft, Layers, Users } from "lucide-react";
import { ActiveBadge } from "@/components/shared/status-badges";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadMoreButton } from "@/components/shared/load-more-button";
import { CourseCover } from "@/components/course/course-cover";
import { loadMoreTeacherCoursesAction } from "@/actions/course-listing";
import type { CourseChunk, CourseListRow } from "@/lib/course-listing-types";
import { excerpt, faNumber } from "@/lib/utils";

/**
 * آپدیت ۲۰ — فهرست دوره‌های مدرس
 *
 * بار اول ۶ دوره و هر کلیک ۶ دوره بعدی؛ فقط دوره‌های تخصیص‌یافته به همین مدرس
 * (فیلتر در لودر سمت سرور اعمال می‌شود، نه در کلاینت).
 * کارت‌ها با کاور مشترک 16:9 و چیدمان ریسپانسیو نمایش داده می‌شوند.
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
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map((course, index) => (
          <Link
            key={course.id}
            href={`/teacher/courses/${course.id}`}
            className="group flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-soft transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-soft-lg"
          >
            <CourseCover
              courseId={course.id}
              coverImage={course.coverImage}
              alt={`کاور دوره ${course.title}`}
              priority={index < 3}
            >
              {course.groupCodes.length > 0 ? (
                <div className="absolute bottom-3 end-3 flex max-w-[75%] flex-wrap justify-end gap-1">
                  {course.groupCodes.map((code) => (
                    <span
                      key={code}
                      className="rounded-full bg-black/35 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur"
                    >
                      گروه {code}
                    </span>
                  ))}
                </div>
              ) : null}
            </CourseCover>

            <div className="flex flex-1 flex-col gap-3 p-4 sm:p-5">
              <div className="flex items-start justify-between gap-2">
                <h2
                  className="line-clamp-2 min-h-[2rem] min-w-0 break-words text-base font-bold leading-snug text-foreground"
                  title={course.title}
                >
                  {course.title}
                </h2>
                <ActiveBadge isActive={course.isActive} />
              </div>

              {course.description ? (
                <p className="line-clamp-2 min-h-[2.5rem] break-words text-sm leading-relaxed text-muted-foreground">
                  {excerpt(course.description, 140)}
                </p>
              ) : (
                <p className="min-h-[2.5rem] text-sm text-muted-foreground">بدون توضیح</p>
              )}

              <div className="mt-auto flex items-center justify-between gap-3 border-t border-border/70 pt-3">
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
            </div>
          </Link>
        ))}
      </div>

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
