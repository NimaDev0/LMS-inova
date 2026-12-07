import type { Metadata } from "next";
import { db } from "@/lib/db";
import { StudentsTable } from "./students-table";
import { UserPlus, Users } from "lucide-react";

export const metadata: Metadata = { title: "مدیریت هنرجویان" };
export const dynamic = "force-dynamic";

export default async function AdminStudentsPage() {
  const [students, courses] = await Promise.all([
    db.user.findMany({
      where: { role: "STUDENT" },
      orderBy: { createdAt: "desc" },
      include: {
        enrollments: {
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
          <h1 className="text-2xl font-extrabold text-slate-900">مدیریت هنرجویان</h1>
          <p className="text-sm text-slate-500">
            ایجاد حساب، تعیین رمز عبور و تخصیص دوره به هنرجویان
          </p>
        </div>
      </header>

      <StudentsTable
        students={students.map((s) => ({
          id: s.id,
          fullName: s.fullName,
          username: s.username,
          isActive: s.isActive,
          // اطلاعات محرمانه — صرفاً در پنل ادمین نمایش داده می‌شود
          phone: s.phone,
          nationalId: s.nationalId,
          parentPhone: s.parentPhone,
          avatarKey: s.avatarKey,
          deactivationReason: s.deactivationReason,
          deactivationAmount: s.deactivationAmount,
          deactivationPayUrl: s.deactivationPayUrl,
          deactivationPayTitle: s.deactivationPayTitle,
          deactivatedAt: s.deactivatedAt ? s.deactivatedAt.toISOString() : null,
          createdAt: s.createdAt.toISOString(),
          courses: s.enrollments.map((e) => ({
            id: e.course.id,
            title: e.course.title,
            isActive: e.course.isActive,
          })),
        }))}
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
