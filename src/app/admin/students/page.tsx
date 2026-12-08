import type { Metadata } from "next";
import { UserPlus, Users } from "lucide-react";
import { loadAdminStudentsPage, loadCourseOptions } from "@/lib/admin-people";
import { StudentsTable } from "./students-table";

export const metadata: Metadata = { title: "مدیریت هنرجویان" };
export const dynamic = "force-dynamic";

/**
 * آپدیت ۱۹ — بارگذاری اولیه فقط ۱۰ هنرجو
 *
 * پیش‌تر همه هنرجویان همراه تمام ثبت‌نام‌ها یک‌جا خوانده می‌شد؛ اکنون صفحهٔ
 * نخست با `skip/take` و فیلدهای محدود می‌آید و بقیه با دکمه «بارگذاری بیشتر».
 */
export default async function AdminStudentsPage() {
  const [studentsPage, courses] = await Promise.all([loadAdminStudentsPage(), loadCourseOptions()]);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-extrabold text-slate-900">مدیریت هنرجویان</h1>
          <p className="text-sm text-slate-500">
            ایجاد حساب، تعیین رمز عبور و تخصیص دوره به هنرجویان
          </p>
        </div>
      </header>

      <StudentsTable
        initialStudents={studentsPage.rows}
        initialTotal={studentsPage.total}
        initialNextOffset={studentsPage.nextOffset}
        courses={courses}
      />

      <p className="flex flex-wrap items-center gap-2 text-xs leading-relaxed text-slate-400">
        <UserPlus className="size-3.5" />
        با غیرفعال‌کردن حساب، نشست فعال هنرجو نیز بی‌درنگ باطل می‌شود.
        <Users className="ms-2 size-3.5" />
        حذف هنرجو، پیام‌های سیستم قدیم، مکاتبات و ثبت‌نام‌های او را نیز حذف می‌کند.
      </p>
    </div>
  );
}
