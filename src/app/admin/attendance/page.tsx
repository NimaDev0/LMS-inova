import type { Metadata } from "next";
import Link from "next/link";
import { CalendarCheck, ChevronLeft, Download, Search } from "lucide-react";
import { requireAdmin } from "@/lib/guards";
import { sweepExpiredSessions } from "@/lib/attendance";
import {
  ATTENDANCE_LIST_PAGE_SIZE,
  listAttendanceCourses,
} from "@/lib/attendance-overview";
import { parseServerPage } from "@/lib/pagination";
import { EmptyState } from "@/components/shared/empty-state";
import { ServerPagination } from "@/components/shared/server-pagination";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/inputs";
import { faNumber } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "مدیریت حضور و غیاب" };

const BASE_PATH = "/admin/attendance";

/**
 * صفحه «حضور و غیاب» ادمین — فقط فهرست دوره‌ها
 *
 * - در این صفحه فقط نام دوره‌ها (حداکثر ۱۰ مورد در هر صفحه) خوانده و نمایش داده
 *   می‌شود؛ هیچ جلسه، هنرجو، سابقه یا آمار تجمیعی بارگذاری نمی‌شود.
 * - جلسات و اطلاعات حضور و غیاب هر دوره فقط پس از کلیک روی نام دوره از مسیر
 *   `/admin/attendance/course/[courseId]` بارگذاری می‌شوند.
 */
export default async function AdminAttendancePage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string }>;
}) {
  await requireAdmin();
  await sweepExpiredSessions();

  const params = await searchParams;
  const q = (params.q ?? "").trim();

  const courseList = await listAttendanceCourses({
    q,
    page: parseServerPage(params.page),
  });

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h1 className="flex items-center gap-2 text-xl font-extrabold text-slate-900 sm:text-2xl">
            <CalendarCheck className="size-6 shrink-0 text-violet-500" />
            مدیریت حضور و غیاب
          </h1>
          <p className="text-sm text-slate-500">
            برای مشاهده جلسات و سوابق هر دوره، روی نام دوره کلیک کنید
          </p>
        </div>
        <Button asChild variant="gradient" className="w-full sm:w-auto">
          <Link href="/api/attendance/export" prefetch={false}>
            <Download />
            خروجی Excel
          </Link>
        </Button>
      </header>

      <Card className="p-4">
        <form
          className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_auto]"
          action={BASE_PATH}
        >
          <Input
            name="q"
            defaultValue={q}
            placeholder="جست‌وجوی نام دوره…"
            className="min-h-10"
            aria-label="جست‌وجوی نام دوره"
          />
          <div className="flex items-center gap-2">
            <Button type="submit" variant="outline" className="min-h-10 flex-1">
              <Search />
              جست‌وجو
            </Button>
            <Button asChild variant="ghost" size="sm" className="min-h-10">
              <Link href={BASE_PATH}>حذف</Link>
            </Button>
          </div>
        </form>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2 text-sm">
            <CalendarCheck className="size-4 text-violet-500" />
            دوره‌ها
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold tabular-nums text-slate-600">
              {faNumber(courseList.total)} دوره
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {courseList.items.length === 0 ? (
            <div className="p-5">
              <EmptyState
                icon={CalendarCheck}
                title="دوره‌ای برای نمایش وجود ندارد"
                description="پس از ایجاد دوره، مدیریت حضور و غیاب آن از همین بخش در دسترس است."
              />
            </div>
          ) : (
            <ul className="divide-y divide-border/70">
              {courseList.items.map((course) => (
                <li key={course.id}>
                  <Link
                    href={`${BASE_PATH}/course/${course.id}`}
                    className="group flex min-w-0 items-center gap-3 px-4 py-3 transition-colors hover:bg-violet-50/40 sm:px-5"
                  >
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-600">
                      <CalendarCheck className="size-5" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1 break-words text-sm font-bold text-slate-800 sm:text-[15px]">
                      {course.title}
                    </span>
                    <ChevronLeft className="size-5 shrink-0 text-slate-300 transition-all group-hover:-translate-x-1 group-hover:text-violet-500" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <ServerPagination
            basePath={BASE_PATH}
            params={{ q }}
            page={courseList.page}
            totalPages={courseList.totalPages}
            total={courseList.total}
            pageSize={ATTENDANCE_LIST_PAGE_SIZE}
            itemLabel="دوره"
            ariaLabel="صفحه‌بندی دوره‌ها"
          />
        </CardContent>
      </Card>
    </div>
  );
}
