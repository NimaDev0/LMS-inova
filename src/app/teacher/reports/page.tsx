import type { Metadata } from "next";
import Link from "next/link";
import {
  CheckCircle2,
  ClipboardList,
  Clock,
  Download,
  FileSpreadsheet,
  Users,
} from "lucide-react";
import { requireTeacher } from "@/lib/guards";
import { getTeacherGroupPairs } from "@/lib/course-groups";
import { buildReportOverview, listReportStudents, REPORT_STUDENT_PAGE_SIZE } from "@/lib/reports";
import { parseServerPage } from "@/lib/pagination";
import { formatMonthKeyFa } from "@/lib/validation";
import { db } from "@/lib/db";
import { StatCard } from "@/components/shared/stat-card";
import { EmptyState } from "@/components/shared/empty-state";
import { ServerPagination } from "@/components/shared/server-pagination";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/inputs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { faNumber } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "گزارش دوره‌های من" };

const BASE_PATH = "/teacher/reports";

/**
 * آپدیت ۱۸ — عملکرد هنرجویان با صفحه‌بندی سمت سرور (۱۰ نفر در هر صفحه)
 * آمار و جدول‌های دوره/ماهانه با کوئری‌های تجمیعی خوانده می‌شوند و محدوده
 * دوره‌ها در همان کوئری سمت سرور اعمال می‌شود.
 */
export default async function TeacherReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ courseId?: string; groupId?: string; month?: string; page?: string }>;
}) {
  const teacher = await requireTeacher();
  const params = await searchParams;

  // آپدیت ۲۴ — دامنه گزارش فقط گروه‌های تخصیص‌یافته به همین مدرس
  const groupPairs = await getTeacherGroupPairs(teacher.id);
  const allGroupIds = groupPairs.map((pair) => pair.groupId);
  const courseIds = [...new Set(groupPairs.map((pair) => pair.courseId))];

  const courses = Array.from(
    new Map(groupPairs.map((pair) => [pair.courseId, pair.courseTitle])).entries()
  ).map(([id, title]) => ({ id, title }));

  const courseIdRaw = Number(params.courseId);
  const courseId =
    Number.isInteger(courseIdRaw) && courseIds.includes(courseIdRaw) ? courseIdRaw : null;
  const groupIdRaw = Number(params.groupId);
  const groupId =
    Number.isInteger(groupIdRaw) && groupPairs.some((pair) => pair.groupId === groupIdRaw)
      ? groupIdRaw
      : null;
  const groupIds = groupId ? [groupId] : allGroupIds;
  const month =
    params.month && /^\d{4}-\d{2}$/.test(params.month) ? params.month : null;

  const filters = { courseIds, courseId, monthKey: month, groupIds };
  const [overview, studentsPage] = await Promise.all([
    buildReportOverview(filters),
    listReportStudents({ ...filters, page: parseServerPage(params.page) }),
  ]);

  const query = new URLSearchParams();
  if (courseId) query.set("courseId", String(courseId));
  if (groupId) query.set("groupId", String(groupId));
  if (month) query.set("month", month);
  const exportHref = `/api/reports/export${query.toString() ? `?${query.toString()}` : ""}`;
  const pageParams = {
    courseId: courseId ? String(courseId) : "",
    groupId: groupId ? String(groupId) : "",
    month: month ?? "",
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="flex items-center gap-2 text-2xl font-extrabold text-slate-900">
            <FileSpreadsheet className="size-6 text-violet-500" />
            گزارش دوره‌های من
          </h1>
          <p className="text-sm text-slate-500">
            عملکرد هنرجویان دوره‌های اختصاص‌یافته — فقط داده‌های مجاز شما نمایش داده می‌شود.
          </p>
        </div>
        <Button asChild variant="gradient">
          <Link href={exportHref} prefetch={false}>
            <Download />
            خروجی Excel
          </Link>
        </Button>
      </header>

      <Card className="p-4">
        <form className="grid gap-3 sm:grid-cols-[1fr_1fr_220px_auto_auto]" action={BASE_PATH}>
          <NativeSelect name="courseId" defaultValue={courseId ? String(courseId) : ""}>
            <option value="">همه دوره‌های من</option>
            {courses.map((course) => (
              <option key={course.id} value={course.id}>
                {course.title}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect name="groupId" defaultValue={groupId ? String(groupId) : ""}>
            <option value="">همه گروه‌های من</option>
            {groupPairs.map((pair) => (
              <option key={pair.groupId} value={pair.groupId}>
                {pair.courseTitle} - {pair.code}
              </option>
            ))}
          </NativeSelect>
          <Input type="month" name="month" defaultValue={month ?? ""} dir="ltr" />
          <Button type="submit" variant="outline">
            اعمال فیلتر
          </Button>
          <Link
            href={BASE_PATH}
            className="flex items-center justify-center rounded-lg px-3 text-xs font-semibold text-slate-400 hover:text-violet-600"
          >
            حذف فیلترها
          </Link>
        </form>
      </Card>

      {courses.length === 0 ? (
        <EmptyState
          icon={FileSpreadsheet}
          title="هنوز دوره‌ای به شما تخصیص نیافته است"
          description="گزارش‌ها پس از تخصیص دوره توسط مدیریت در دسترس قرار می‌گیرند."
        />
      ) : (
        <>
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              icon={ClipboardList}
              value={faNumber(overview.totals.assignments)}
              label="تکلیف فعال"
              tone="violet"
            />
            <StatCard
              icon={Users}
              value={faNumber(overview.totals.submissions)}
              label="ارسال پاسخ"
              tone="blue"
            />
            <StatCard
              icon={Clock}
              value={faNumber(overview.totals.pending)}
              label="در انتظار ارزیابی"
              tone="amber"
            />
            <StatCard
              icon={CheckCircle2}
              value={faNumber(overview.totals.averageScore)}
              label="میانگین امتیاز"
              tone="emerald"
            />
          </section>

          <Card>
            <CardHeader>
              <CardTitle className="flex flex-wrap items-center gap-2 text-sm">
                عملکرد هنرجویان
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold tabular-nums text-slate-600">
                  {faNumber(studentsPage.total)} هنرجو
                </span>
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {studentsPage.items.length === 0 ? (
                <p className="px-5 py-8 text-center text-xs text-slate-400">
                  داده‌ای برای این بازه ثبت نشده است.
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>هنرجو</TableHead>
                      <TableHead>دوره - گروه</TableHead>
                      <TableHead>ارسال</TableHead>
                      <TableHead>موفق</TableHead>
                      <TableHead>در انتظار</TableHead>
                      <TableHead>نیازمند اصلاح</TableHead>
                      <TableHead>مجموع امتیاز</TableHead>
                      <TableHead>میانگین درصد</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {studentsPage.items.map((row) => (
                      <TableRow key={`${row.studentId}-${row.courseTitle}`}>
                        <TableCell className="font-semibold text-slate-800">
                          {row.studentName}
                        </TableCell>
                        <TableCell className="text-xs text-slate-500">
                          {row.groupCode
                            ? `${row.courseTitle} - ${row.groupCode}`
                            : row.courseTitle}
                        </TableCell>
                        <TableCell className="text-xs">{faNumber(row.submitted)}</TableCell>
                        <TableCell className="text-xs text-emerald-600">
                          {faNumber(row.successful)}
                        </TableCell>
                        <TableCell className="text-xs text-amber-600">
                          {faNumber(row.pending)}
                        </TableCell>
                        <TableCell className="text-xs text-blue-600">
                          {faNumber(row.revision)}
                        </TableCell>
                        <TableCell className="text-xs font-bold text-slate-800">
                          {faNumber(row.totalScore)}
                        </TableCell>
                        <TableCell className="text-xs">
                          {faNumber(row.averagePercent)}٪
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
              <ServerPagination
                basePath={BASE_PATH}
                params={pageParams}
                page={studentsPage.page}
                totalPages={studentsPage.totalPages}
                total={studentsPage.total}
                pageSize={REPORT_STUDENT_PAGE_SIZE}
                itemLabel="هنرجو"
                ariaLabel="صفحه‌بندی عملکرد هنرجویان"
              />
            </CardContent>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-sm">عملکرد دوره - گروه</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {overview.courses.map((course) => (
                  <div
                    key={course.courseId}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50/70 px-3 py-2.5"
                  >
                    <div>
                      <p className="text-xs font-bold text-slate-800">{course.courseTitle}</p>
                      <p className="text-[10px] text-slate-400">
                        {faNumber(course.students)} هنرجو — {faNumber(course.assignments)} تکلیف
                      </p>
                    </div>
                    <div className="flex items-center gap-3 text-[11px] text-slate-500">
                      <span>{faNumber(course.submissions)} ارسال</span>
                      <span className="text-amber-600">{faNumber(course.pending)} در انتظار</span>
                      <span className="font-bold text-slate-700">
                        {faNumber(course.averageScore)} میانگین
                      </span>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-sm">گزارش ماهانه</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {overview.monthly.length === 0 ? (
                  <p className="py-4 text-center text-xs text-slate-400">داده‌ای ثبت نشده است.</p>
                ) : (
                  overview.monthly.map((row) => (
                    <div
                      key={row.monthKey}
                      className="flex items-center justify-between rounded-lg bg-slate-50/70 px-3 py-2 text-xs"
                    >
                      <span className="font-bold text-slate-700">
                        {formatMonthKeyFa(row.monthKey)}
                      </span>
                      <span className="text-slate-500">{faNumber(row.submissions)} ارسال</span>
                      <span className="text-emerald-600">{faNumber(row.successful)} موفق</span>
                      <span className="font-bold text-violet-600">
                        {faNumber(row.totalScore)} امتیاز
                      </span>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
