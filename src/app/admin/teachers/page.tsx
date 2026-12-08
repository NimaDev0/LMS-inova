import type { Metadata } from "next";
import { UserRoundCheck, Users } from "lucide-react";
import { loadAdminTeachersPage, loadCourseOptions } from "@/lib/admin-people";
import { TeachersTable } from "./teachers-table";

export const metadata: Metadata = { title: "مدیریت مدرس‌ها" };
export const dynamic = "force-dynamic";

/**
 * آپدیت ۱۹ — بارگذاری اولیه فقط ۱۰ مدرس
 *
 * پیش‌تر همه مدرس‌ها همراه تمام تخصیص دوره‌ها یک‌جا خوانده می‌شد؛ اکنون صفحهٔ
 * نخست با `skip/take` و فیلدهای محدود می‌آید و بقیه با دکمه «بارگذاری بیشتر».
 */
export default async function AdminTeachersPage() {
  const [teachersPage, courses] = await Promise.all([loadAdminTeachersPage(), loadCourseOptions()]);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-extrabold text-slate-900">مدیریت مدرس‌ها</h1>
          <p className="text-sm text-slate-500">
            ایجاد حساب مدرس، تعیین رمز عبور و تخصیص دوره‌های آموزشی
          </p>
        </div>
      </header>

      <TeachersTable
        initialTeachers={teachersPage.rows}
        initialTotal={teachersPage.total}
        initialNextOffset={teachersPage.nextOffset}
        courses={courses}
      />

      <p className="flex flex-wrap items-center gap-2 text-xs leading-relaxed text-slate-400">
        <UserRoundCheck className="size-3.5" />
        ثبت‌نام عمومی مدرس وجود ندارد؛ حساب‌ها فقط از همین صفحه ساخته می‌شوند.
        <Users className="ms-2 size-3.5" />
        با حذف مدرس، تخصیص دوره‌ها برداشته می‌شود اما سوابق مکاتبات حفظ می‌گردد.
      </p>
    </div>
  );
}
