import type { Metadata } from "next";
import Link from "next/link";
import { CalendarCheck, ChevronLeft } from "lucide-react";
import { requireTeacher } from "@/lib/guards";
import { sweepExpiredSessions } from "@/lib/attendance";
import {
  ATTENDANCE_LIST_PAGE_SIZE,
  listTeacherCourses,
} from "@/lib/attendance-overview";
import { parseServerPage } from "@/lib/pagination";
import { EmptyState } from "@/components/shared/empty-state";
import { ServerPagination } from "@/components/shared/server-pagination";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { faNumber } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "مدیریت حضور و غیاب" };

const BASE_PATH = "/teacher/attendance";

/**
 * صفحه «حضور و غیاب» مدرس — فقط فهرست دوره‌های تخصیص‌یافته
 *
 * - فقط نام دوره‌های مجاز همین مدرس (حداکثر ۱۰ مورد در هر صفحه) خوانده می‌شود.
 * - جلسات و اطلاعات حضور و غیاب هر جلسه فقط پس از ورود به دوره از مسیر
 *   `/teacher/attendance/course/[courseId]` بارگذاری می‌شوند.
 */
export default async function TeacherAttendancePage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const teacher = await requireTeacher();
  await sweepExpiredSessions();

  const params = await searchParams;
  const courseList = await listTeacherCourses({
    teacherId: teacher.id,
    page: parseServerPage(params.page),
  });

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="flex items-center gap-2 text-xl font-extrabold text-slate-900 sm:text-2xl">
          <CalendarCheck className="size-6 shrink-0 text-violet-500" />
          مدیریت حضور و غیاب
        </h1>
        <p className="text-sm text-slate-500">
          برای مشاهده جلسات و ثبت حضور و غیاب، روی نام دوره تخصیص‌یافته به خود کلیک کنید
        </p>
      </header>

      {courseList.total === 0 ? (
        <EmptyState
          icon={CalendarCheck}
          title="هنوز دوره‌ای به شما تخصیص نیافته است"
          description="امکان مدیریت حضور و غیاب پس از تخصیص دوره توسط مدیریت فراهم می‌شود."
        />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="flex flex-wrap items-center gap-2 text-sm">
              <CalendarCheck className="size-4 text-violet-500" />
              دوره‌های من
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold tabular-nums text-slate-600">
                {faNumber(courseList.total)} دوره
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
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
            <ServerPagination
              basePath={BASE_PATH}
              params={{}}
              page={courseList.page}
              totalPages={courseList.totalPages}
              total={courseList.total}
              pageSize={ATTENDANCE_LIST_PAGE_SIZE}
              itemLabel="دوره"
              ariaLabel="صفحه‌بندی دوره‌های مدرس"
            />
          </CardContent>
        </Card>
      )}

      <div className="rounded-xl border border-border bg-card p-4">
        <p className="text-xs leading-relaxed text-slate-500">
          گزارش کامل وضعیت‌ها را می‌توانید از بخش <Link href="/teacher/reports" className="font-semibold text-violet-600">گزارش‌ها</Link>{" "}
          یا از داخل هر جلسه با خروجی Excel دریافت کنید.
        </p>
      </div>
    </div>
  );
}
