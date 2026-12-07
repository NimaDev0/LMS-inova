import type { Metadata } from "next";
import { UserRoundCheck, Users } from "lucide-react";
import { db } from "@/lib/db";
import { TeachersTable } from "./teachers-table";

export const metadata: Metadata = { title: "مدیریت مدرس‌ها" };
export const dynamic = "force-dynamic";

export default async function AdminTeachersPage() {
  const [teachers, courses] = await Promise.all([
    db.user.findMany({
      where: { role: "TEACHER" },
      orderBy: { createdAt: "desc" },
      include: {
        teacherCourses: {
          include: { course: { select: { id: true, title: true, isActive: true } } },
        },
      },
    }),
    db.course.findMany({
      orderBy: { createdAt: "desc" },
      select: { id: true, title: true, isActive: true },
    }),
  ]);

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
        teachers={teachers.map((t) => ({
          id: t.id,
          fullName: t.fullName,
          username: t.username,
          // کد ملی — صرفاً در پنل ادمین نمایش داده می‌شود
          nationalId: t.nationalId,
          avatarKey: t.avatarKey,
          isActive: t.isActive,
          createdAt: t.createdAt.toISOString(),
          courses: t.teacherCourses.map((tc) => ({
            id: tc.course.id,
            title: tc.course.title,
            isActive: tc.course.isActive,
          })),
        }))}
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
