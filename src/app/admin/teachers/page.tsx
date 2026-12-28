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
    <div className="admin-page admin-people">
      <header className="admin-heading admin-heading-row">
        <div className="space-y-1">
          <h1>مدیریت مدرس‌ها</h1>
          <p className="text-sm text-muted-foreground">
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

      <p className="admin-footnote">
        <UserRoundCheck className="size-3.5" />
        ثبت‌نام عمومی مدرس وجود ندارد؛ حساب‌ها فقط از همین صفحه ساخته می‌شوند.
        <Users className="size-3.5" />
        با حذف مدرس، تخصیص دوره‌ها برداشته می‌شود اما سوابق مکاتبات حفظ می‌گردد.
      </p>
    </div>
  );
}
