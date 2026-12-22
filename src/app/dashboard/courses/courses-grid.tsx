"use client";

import * as React from "react";
import { BookOpen } from "lucide-react";
import { StudentCourseCard } from "@/components/student/course-card";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadMoreButton } from "@/components/shared/load-more-button";
import { loadMoreStudentCoursesAction } from "@/actions/course-listing";
import type { CourseChunk, StudentCourseListRow } from "@/lib/course-listing-types";

/**
 * آپدیت ۲۰ — دوره‌های من (پنل هنرجو)
 *
 * بار اول ۶ دوره و هر کلیک ۶ دوره بعدی؛ فیلتر «دوره‌های فعالی که همین هنرجو در
 * آن‌ها ثبت‌نام شده» در لودر سمت سرور اعمال می‌شود.
 */
export function StudentCoursesGrid({ initial }: { initial: CourseChunk<StudentCourseListRow> }) {
  const [rows, setRows] = React.useState<StudentCourseListRow[]>(initial.rows);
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
      const chunk = await loadMoreStudentCoursesAction(nextOffset);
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
        description="به‌محض ثبت‌نام شما در دوره‌ها، این‌جا نمایش داده می‌شوند."
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map((course, index) => (
          <StudentCourseCard
            key={course.id}
            index={index}
            priority={index < 3}
            course={{
              id: course.id,
              title: course.title,
              description: course.description,
              coverImage: course.coverImage,
              sessionsCount: course.sessionCount,
              groupCode: course.groupCode,
              teacherName: course.teacherName,
            }}
          />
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
