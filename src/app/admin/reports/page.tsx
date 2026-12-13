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
import { requireAdmin } from "@/lib/guards";
import { getManagedCourseIds } from "@/lib/assignments";
import { buildReportOverview, listReportStudents, REPORT_STUDENT_PAGE_SIZE } from "@/lib/reports";
import { parseServerPage } from "@/lib/pagination";
import { formatMonthKeyFa } from "@/lib/validation";
import { db } from "@/lib/db";
import { StatCard } from "@/components/shared/stat-card";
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
export const metadata: Metadata = { title: "گزارش‌های مدیریتی" };

const BASE_PATH = "/admin/reports";

/**
 * آپدیت ۱۸ — بهینه‌سازی Performance گزارش‌های مدیریتی
 *
 * - آمار بالای صفحه و جدول‌های دوره/مدرس/ماهانه با کوئری‌های تجمیعی خوانده
 *   می‌شوند (بدون پیمایش مکرر آرایه‌های حجیم).
 * - «عملکرد هنرجویان» سمت سرور و دیتابیس صفحه‌بندی می‌شود: حداکثر ۱۰ هنرجو در
 *   هر صفحه و اطلاعات هر هنرجو فقط برای همان صفحه خوانده می‌شود.
 * - فیلتر دوره و ماه در جابه‌جایی صفحات حفظ می‌شوند و همهٔ قابلیت‌های قبلی
 *   (خروجی Excel، کارت‌ها، جدول‌ها، گزارش ماهانه) دست‌نخورده مانده‌اند.
 */
export default async function AdminReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ courseId?: string; groupId?: string; month?: string; page?: string }>;
}) {
  const admin = await requireAdmin();
  const params = await searchParams;
  const courseIds = await getManagedCourseIds(admin);

  const courses = await db.course.findMany({
    orderBy: { title: "asc" },
    select: { id: true, title: true },
  });

  const courseIdRaw = Number(params.courseId);
  const courseId =
    Number.isInteger(courseIdRaw) && courseIds.includes(courseIdRaw) ? courseIdRaw : null;
  const groupIdRaw = Number(params.groupId);
  const groupId = Number.isInteger(groupIdRaw) && groupIdRaw > 0 ? groupIdRaw : null;
  const month = params.month && /^\d{4}-\d{2}$/.test(params.month) ? params.month : null;

  // فیلتر گروه ادمین — گزینه‌ها فقط گروه‌های دوره انتخاب‌شده (یا همه)
  const groups = await db.courseGroup.findMany({
    where: courseId ? { courseId } : {},
    orderBy: [{ courseId: "asc" }, { letter: "asc" }, { term: "asc" }],
    select: { id: true, code: true, courseId: true, course: { select: { title: true } } },
  });
  const validGroupId =
    groupId && groups.some((group) => group.id === groupId) ? groupId : null;

  const filters = {
    courseIds,
    courseId,
    monthKey: month,
    groupIds: validGroupId ? [validGroupId] : null,
  };
  const [overview, studentsPage] = await Promise.all([
    buildReportOverview(filters),
    listReportStudents({ ...filters, page: parseServerPage(params.page) }),
  ]);

  const query = new URLSearchParams();
  if (courseId) query.set("courseId", String(courseId));
  if (validGroupId) query.set("groupId", String(validGroupId));
  if (month) query.set("month", month);
  const exportHref = `/api/reports/export${query.toString() ? `?${query.toString()}` : ""}`;
  const pageParams = {
    courseId: courseId ? String(courseId) : "",
    groupId: validGroupId ? String(validGroupId) : "",
    month: month ?? "",
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h1 className="flex items-center gap-2 text-2xl font-extrabold text-slate-900">
            <FileSpreadsheet className="size-6 shrink-0 text-violet-500" />
            گزارش‌های مدیریتی
          </h1>
          <p className="break-words text-sm text-slate-500">
            گزارش عملکرد هنرجویان، مدرس‌ها، دوره‌ها و رتبه‌بندی ماهانه — با خروجی Excel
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
        <form
          className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_200px_auto_auto] sm:items-end"
          action={BASE_PATH}
        >
          <label className="grid min-w-0 gap-1.5">
            <span className="text-[11px] font-semibold text-slate-500">دوره</span>
            <NativeSelect name="courseId" defaultValue={courseId ? String(courseId) : ""}>
              <option value="">همه دوره‌ها</option>
              {courses.map((course) => (
                <option key={course.id} value={course.id}>
                  {course.title}
                </option>
              ))}
            </NativeSelect>
          </label>
          <label className="grid min-w-0 gap-1.5">
            <span className="text-[11px] font-semibold text-slate-500">گروه</span>
            <NativeSelect name="groupId" defaultValue={validGroupId ? String(validGroupId) : ""}>
              <option value="">همه گروه‌ها</option>
              {groups.map((group) => (
                <option key={group.id} value={group.id}>
                  {group.course.title} - {group.code}
                </option>
              ))}
            </NativeSelect>
          </label>
          <label className="grid min-w-0 gap-1.5">
            <span className="text-[11px] font-semibold text-slate-500">ماه گزارش</span>
            <Input type="month" name="month" defaultValue={month ?? ""} dir="ltr" />
          </label>
          <Button type="submit" variant="outline" className="h-10 w-full sm:w-auto">
            اعمال فیلتر
          </Button>
          <Link
            href={BASE_PATH}
            className="flex min-h-10 items-center justify-center rounded-lg px-3 text-xs font-semibold text-slate-400 transition-colors hover:text-violet-600"
          >
            حذف فیلترها
          </Link>
        </form>
      </Card>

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
            <>
              {/* موبایل: کارت اطلاعاتی — همه ۹ ستون حفظ می‌شوند */}
              <ul className="space-y-2 p-3 sm:hidden">
                {studentsPage.items.map((row) => (
                  <li
                    key={`m-${row.studentId}-${row.courseTitle}`}
                    className="rounded-xl border border-border bg-slate-50/50 p-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-1.5">
                      <p className="min-w-0 break-words text-[13px] font-bold text-slate-800">
                        {row.studentName}
                      </p>
                      <span className="rounded-full bg-violet-50 px-2 py-0.5 text-[10px] font-bold text-violet-600">
                        {row.rankTitle}
                      </span>
                    </div>
                    <p className="mt-0.5 break-words text-[11px] text-slate-500">
                      {row.groupCode ? `${row.courseTitle} - ${row.groupCode}` : row.courseTitle}
                    </p>
                    <dl className="mt-2 grid grid-cols-2 gap-1.5 text-[11px]">
                      {[
                        { label: "ارسال", value: faNumber(row.submitted), tone: "text-slate-700" },
                        {
                          label: "موفق",
                          value: faNumber(row.successful),
                          tone: "text-emerald-600",
                        },
                        {
                          label: "در انتظار",
                          value: faNumber(row.pending),
                          tone: "text-amber-600",
                        },
                        {
                          label: "نیازمند اصلاح",
                          value: faNumber(row.revision),
                          tone: "text-blue-600",
                        },
                        {
                          label: "مجموع امتیاز",
                          value: faNumber(row.totalScore),
                          tone: "font-bold text-slate-800",
                        },
                        {
                          label: "میانگین",
                          value: `${faNumber(row.averagePercent)}٪`,
                          tone: "text-slate-700",
                        },
                      ].map((cell) => (
                        <div
                          key={cell.label}
                          className="flex items-center justify-between gap-2 rounded-lg bg-card px-2 py-1.5"
                        >
                          <dt className="text-slate-500">{cell.label}</dt>
                          <dd className={`tabular-nums ${cell.tone}`}>{cell.value}</dd>
                        </div>
                      ))}
                    </dl>
                  </li>
                ))}
              </ul>

              {/* دسکتاپ: همان جدول قبلی */}
              <div className="hidden sm:block">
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
                      <TableHead>مقام</TableHead>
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
                        <TableCell className="text-xs font-semibold text-violet-600">
                          {row.rankTitle}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </>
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
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle className="text-sm">عملکرد دوره - گروه</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {overview.courses.map((course) => (
              <div
                key={course.courseId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50/70 px-3 py-2.5 text-[11px]"
              >
                <div className="min-w-0">
                  <p className="break-words text-xs font-bold text-slate-800">
                    {course.courseTitle}
                  </p>
                  <p className="text-[10px] text-slate-400">
                    {faNumber(course.students)} هنرجو — {faNumber(course.assignments)} تکلیف
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-500">
                  <span>{faNumber(course.submissions)} ارسال</span>
                  <span className="text-amber-600">{faNumber(course.pending)} در انتظار</span>
                  <span className="text-blue-600">{faNumber(course.revision)} اصلاح</span>
                  <span className="font-bold text-slate-700">
                    {faNumber(course.averageScore)} میانگین
                  </span>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardHeader>
            <CardTitle className="text-sm">عملکرد مدرس‌ها</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {/* موبایل: کارت اطلاعاتی */}
            <ul className="space-y-2 p-3 sm:hidden">
              {overview.teachers.map((row) => (
                <li
                  key={`m-${row.teacherName}`}
                  className="rounded-xl border border-border bg-slate-50/50 p-3"
                >
                  <p className="break-words text-[13px] font-bold text-slate-800">
                    {row.teacherName}
                  </p>
                  <dl className="mt-2 grid grid-cols-2 gap-1.5 text-[11px]">
                    {[
                      { label: "دوره", value: faNumber(row.courses), tone: "text-slate-700" },
                      { label: "تکلیف", value: faNumber(row.assignments), tone: "text-slate-700" },
                      { label: "ارسال", value: faNumber(row.submissions), tone: "text-slate-700" },
                      { label: "در انتظار", value: faNumber(row.pending), tone: "text-amber-600" },
                    ].map((cell) => (
                      <div
                        key={cell.label}
                        className="flex items-center justify-between gap-2 rounded-lg bg-card px-2 py-1.5"
                      >
                        <dt className="text-slate-500">{cell.label}</dt>
                        <dd className={`tabular-nums ${cell.tone}`}>{cell.value}</dd>
                      </div>
                    ))}
                  </dl>
                </li>
              ))}
            </ul>

            <div className="hidden sm:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>مدرس</TableHead>
                    <TableHead>دوره</TableHead>
                    <TableHead>تکلیف</TableHead>
                    <TableHead>ارسال</TableHead>
                    <TableHead>در انتظار</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {overview.teachers.map((row) => (
                    <TableRow key={row.teacherName}>
                      <TableCell className="font-semibold text-slate-800">
                        {row.teacherName}
                      </TableCell>
                      <TableCell className="text-xs">{faNumber(row.courses)}</TableCell>
                      <TableCell className="text-xs">{faNumber(row.assignments)}</TableCell>
                      <TableCell className="text-xs">{faNumber(row.submissions)}</TableCell>
                      <TableCell className="text-xs text-amber-600">
                        {faNumber(row.pending)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">گزارش ماهانه</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {overview.monthly.length === 0 ? (
            <p className="py-4 text-center text-xs text-slate-400">داده‌ای ثبت نشده است.</p>
          ) : (
            overview.monthly.map((row) => (
              <div
                key={row.monthKey}
                className="rounded-lg border border-border bg-slate-50/60 px-3 py-2.5 text-[11px]"
              >
                <p className="text-xs font-bold text-slate-700">{formatMonthKeyFa(row.monthKey)}</p>
                <div className="mt-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-slate-500">
                  <span>{faNumber(row.submissions)} ارسال</span>
                  <span className="text-emerald-600">{faNumber(row.successful)} موفق</span>
                  <span className="font-bold text-violet-600">{faNumber(row.totalScore)}</span>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
