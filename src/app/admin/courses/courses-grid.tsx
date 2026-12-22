"use client";

import * as React from "react";
import Link from "next/link";
import { BookOpen, ChevronLeft, Layers, Loader2, Pencil, Search, Trash2, Users } from "lucide-react";
import { Card } from "@/components/ui/card";
import { CourseCover } from "@/components/course/course-cover";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/inputs";
import { EmptyState } from "@/components/shared/empty-state";
import { ActiveBadge } from "@/components/shared/status-badges";
import { ActiveToggle } from "@/components/shared/active-toggle";
import { ConfirmActionButton } from "@/components/shared/confirm-action";
import { LoadMoreButton } from "@/components/shared/load-more-button";
import { toggleCourseActiveAction, deleteCourseAction } from "@/actions/courses";
import { loadAdminCoursesAction } from "@/actions/course-listing";
import type { CourseChunk, CourseListRow } from "@/lib/course-listing-types";
import { faNumber, excerpt } from "@/lib/utils";
import { EditCourseDialog } from "./course-dialogs";

/**
 * آپدیت ۲۰ — فهرست دوره‌های پنل ادمین
 *
 * - بار اول فقط ۶ دوره از سرور می‌آید؛ هر کلیک «بارگذاری بیشتر» ۶ دوره بعدی را
 *   اضافه می‌کند و ردیف‌های قبلی دست‌نخورده می‌مانند.
 * - جست‌وجو سمت سرور است (Server Action با debounce)؛ با تغییر عبارت، نتایج قبلی
 *   پاک و نتایج جدید از ابتدای فهرست بارگذاری می‌شوند.
 */
export function AdminCoursesGrid({ initial }: { initial: CourseChunk<CourseListRow> }) {
  const [query, setQuery] = React.useState("");
  const [appliedQuery, setAppliedQuery] = React.useState("");
  const [rows, setRows] = React.useState<CourseListRow[]>(initial.rows);
  const [total, setTotal] = React.useState(initial.total);
  const [nextOffset, setNextOffset] = React.useState<number | null>(initial.nextOffset);
  const [error, setError] = React.useState<string | null>(null);
  const [searching, setSearching] = React.useState(false);
  const [loadingMore, startLoadMore] = React.useTransition();
  const requestRef = React.useRef(0);

  // پس از هر تغییر سمت سرور (ایجاد/ویرایش/حذف + router.refresh) فهرست تازه می‌شود
  React.useEffect(() => {
    requestRef.current += 1;
    setRows(initial.rows);
    setTotal(initial.total);
    setNextOffset(initial.nextOffset);
    setQuery("");
    setAppliedQuery("");
    setError(null);
    setSearching(false);
  }, [initial.rows, initial.total, initial.nextOffset]);

  // جست‌وجوی سمت سرور با debounce؛ نتیجه‌ها از ابتدا و بدون ترکیب با فهرست قبلی
  React.useEffect(() => {
    const nextQuery = query.trim();
    if (nextQuery === appliedQuery) return;

    const timer = setTimeout(() => {
      const requestId = requestRef.current + 1;
      requestRef.current = requestId;
      setSearching(true);
      setError(null);
      setRows([]);
      setTotal(0);
      setNextOffset(null);

      void (async () => {
        try {
          const chunk = await loadAdminCoursesAction({ q: nextQuery, offset: 0 });
          if (requestRef.current !== requestId) return;
          setAppliedQuery(nextQuery);
          if (chunk.error) {
            setError(chunk.error);
            return;
          }
          setRows(chunk.rows);
          setTotal(chunk.total);
          setNextOffset(chunk.nextOffset);
        } catch {
          if (requestRef.current === requestId) setError("جست‌وجوی دوره‌ها ناموفق بود.");
        } finally {
          if (requestRef.current === requestId) setSearching(false);
        }
      })();
    }, 350);

    return () => clearTimeout(timer);
  }, [query, appliedQuery]);

  /** فقط ۶ دوره بعدی خوانده و اضافه می‌شود؛ دوره‌های قبلی دوباره دریافت نمی‌شوند */
  function loadMore() {
    if (nextOffset === null || loadingMore || searching) return;
    setError(null);
    startLoadMore(async () => {
      const chunk = await loadAdminCoursesAction({ q: appliedQuery, offset: nextOffset });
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

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-sm">
          <Search className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="جست‌وجوی عنوان یا توضیح دوره…"
            className="ps-9"
            aria-label="جست‌وجوی دوره"
          />
          {searching ? (
            <Loader2 className="absolute end-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-slate-400" />
          ) : null}
        </div>
        <p className="text-xs font-semibold text-slate-500" role="status">
          {searching
            ? "در حال جست‌وجو…"
            : total === 0
              ? "دوره‌ای برای نمایش نیست."
              : `نمایش ${faNumber(rows.length)} از ${faNumber(total)} دوره`}
        </p>
      </div>

      {rows.length === 0 ? (
        searching ? (
          <div className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-card/60 p-10 text-xs font-semibold text-slate-500">
            <Loader2 className="size-4 animate-spin" />
            در حال جست‌وجو…
          </div>
        ) : appliedQuery ? (
          <EmptyState
            icon={Search}
            title="نتیجه‌ای پیدا نشد"
            description={`برای «${appliedQuery}» دوره‌ای یافت نشد.`}
          />
        ) : (
          <EmptyState
            icon={BookOpen}
            title="هنوز دوره‌ای ساخته نشده است"
            description="نخستین دوره آموزشی مرکز را بسازید تا جلسات و جزوه‌ها را به آن اضافه کنید."
          />
        )
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((course, index) => (
            <Card
              key={course.id}
              className="group flex min-w-0 flex-col overflow-hidden rounded-2xl transition-all duration-200 hover:-translate-y-0.5 hover:shadow-soft-lg"
            >
              {/* هدر کارت — کاور مشترک 16:9 */}
              <CourseCover
                courseId={course.id}
                coverImage={course.coverImage}
                alt={`کاور دوره ${course.title}`}
                priority={index < 3}
              >
                {!course.isActive ? (
                  <span className="absolute start-3 top-3 rounded-full bg-black/40 px-2.5 py-0.5 text-[11px] font-bold text-white backdrop-blur">
                    غیرفعال
                  </span>
                ) : null}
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
                    className="line-clamp-2 min-h-[2.75rem] min-w-0 break-words text-base font-bold leading-snug text-slate-900"
                    title={course.title}
                  >
                    {course.title}
                  </h2>
                  <ActiveBadge isActive={course.isActive} />
                </div>

                {course.description ? (
                  <p className="line-clamp-2 min-h-[2.5rem] break-words text-sm leading-relaxed text-slate-500">
                    {excerpt(course.description, 140)}
                  </p>
                ) : (
                  <p className="min-h-[2.5rem] text-sm text-slate-500">بدون توضیح</p>
                )}

                <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-semibold text-slate-500">
                  <span className="flex items-center gap-1.5">
                    <Layers className="size-4 text-violet-500" />
                    {faNumber(course.sessionCount)} جلسه
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Users className="size-4 text-blue-500" />
                    {faNumber(course.enrollmentCount)} هنرجو
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-1 border-t border-border pt-3">
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/admin/courses/${course.id}`}>
                      مدیریت دوره
                      <ChevronLeft />
                    </Link>
                  </Button>
                  <div className="flex items-center gap-1">
                    <ActiveToggle
                      checked={course.isActive}
                      action={toggleCourseActiveAction.bind(null, course.id)}
                    />
                    <EditCourseDialog
                      course={{
                        id: course.id,
                        title: course.title,
                        description: course.description,
                        isActive: course.isActive,
                      }}
                      trigger={
                        <Button variant="ghost" size="iconSm" title="ویرایش دوره">
                          <Pencil />
                        </Button>
                      }
                    />
                    <ConfirmActionButton
                      action={deleteCourseAction.bind(null, course.id)}
                      title="حذف دوره"
                      description={
                        <>
                          دوره «<b>{course.title}</b>» با {faNumber(course.sessionCount)} جلسه،
                          تمام فایل‌هایش و ثبت‌نام هنرجویان حذف می‌شود. این عمل
                          بازگشت‌پذیر نیست.
                        </>
                      }
                    >
                      <Button
                        variant="ghost"
                        size="iconSm"
                        title="حذف دوره"
                        className="text-red-500 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 />
                      </Button>
                    </ConfirmActionButton>
                  </div>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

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
