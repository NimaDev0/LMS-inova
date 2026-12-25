import type { Metadata } from "next";
import Link from "next/link";
import { Download, UserPlus, Users } from "lucide-react";
import { requireAdmin } from "@/lib/guards";
import { Button } from "@/components/ui/button";
import {
  ADMIN_PEOPLE_PAGE_SIZE,
  loadAdminStudentsPage,
  loadCourseOptions,
} from "@/lib/admin-people";
import { parseServerPage } from "@/lib/pagination";
import { ServerPagination } from "@/components/shared/server-pagination";
import { CreateStudentDialog } from "./student-dialogs";
import { StudentsFilters } from "./students-filters";
import { StudentsTable } from "./students-table";

export const metadata: Metadata = { title: "مدیریت هنرجویان" };
export const dynamic = "force-dynamic";

/** شناسه مثبت از آدرس — هر مقدار نامعتبر نادیده گرفته می‌شود */
function parseId(value: string | undefined): number | null {
  if (!value) return null;
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

/**
 * آپدیت ۲۹ — فیلتر سمت سرور دوره و گروه
 *
 * دوره و گروه در آدرس نگه داشته می‌شوند تا با جابه‌جایی صفحات و بازخوانی صفحه
 * حفظ شوند. هر تغییری در فیلترها، پارامتر `page` را حذف می‌کند و به صفحه اول
 * برمی‌گردد. گروه فقط وقتی معتبر است که متعلق به دوره انتخاب‌شده باشد.
 */
export default async function AdminStudentsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; courseId?: string; groupId?: string; page?: string }>;
}) {
  // کنترل دسترسی سمت سرور — فقط ادمین دکمه خروجی و صفحه را می‌بیند
  const admin = await requireAdmin();

  const params = await searchParams;
  const courses = await loadCourseOptions();

  const q = (params.q ?? "").trim().slice(0, 100);
  const requestedCourseId = parseId(params.courseId);
  const courseId =
    requestedCourseId && courses.some((course) => course.id === requestedCourseId)
      ? requestedCourseId
      : null;
  const requestedGroupId = parseId(params.groupId);
  const groupId =
    courseId && requestedGroupId
      ? courses
          .find((course) => course.id === courseId)
          ?.groups.some((group) => group.id === requestedGroupId)
        ? requestedGroupId
        : null
      : null;

  const studentsPage = await loadAdminStudentsPage({
    page: parseServerPage(params.page),
    filters: { q, courseId, groupId },
  });

  const hasFilters = Boolean(q || courseId || groupId);
  // کلید تغییر فیلتر/صفحه: با هر تغییر، انتخاب‌های صفحه قبلی پاک می‌شوند
  const filterKey = `${studentsPage.page}|${q}|${courseId ?? ""}|${groupId ?? ""}`;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-extrabold text-slate-900">مدیریت هنرجویان</h1>
          <p className="text-sm text-slate-500">
            فیلتر بر اساس دوره و گروه، جست‌وجو و مدیریت حساب هنرجویان
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {admin.role === "ADMIN" ? (
            <Button asChild variant="gradient" className="w-full sm:w-auto">
              <Link href="/api/admin/students/export" prefetch={false}>
                <Download />
                خروجی Excel
              </Link>
            </Button>
          ) : null}
          <CreateStudentDialog />
        </div>
      </header>

      <StudentsFilters
        courses={courses}
        q={q}
        courseId={courseId}
        groupId={groupId}
        total={studentsPage.total}
      />

      <StudentsTable
        students={studentsPage.rows}
        courses={courses}
        filterKey={filterKey}
        hasFilters={hasFilters}
        defaultCourseId={courseId}
      />

      {studentsPage.total > 0 ? (
        <ServerPagination
          basePath="/admin/students"
          params={{
            q: q || undefined,
            courseId: courseId ? String(courseId) : undefined,
            groupId: groupId ? String(groupId) : undefined,
          }}
          page={studentsPage.page}
          totalPages={studentsPage.totalPages}
          total={studentsPage.total}
          pageSize={ADMIN_PEOPLE_PAGE_SIZE}
          itemLabel="هنرجو"
          ariaLabel="صفحه‌بندی هنرجویان"
        />
      ) : null}

      <p className="flex flex-wrap items-center gap-2 text-xs leading-relaxed text-slate-400">
        <UserPlus className="size-3.5" />
        با غیرفعال‌کردن حساب، نشست فعال هنرجو نیز بی‌درنگ باطل می‌شود.
        <Users className="ms-2 size-3.5" />
        حذف هنرجو، پیام‌های سیستم قدیم، مکاتبات و ثبت‌نام‌های او را نیز حذف می‌کند.
      </p>
    </div>
  );
}
