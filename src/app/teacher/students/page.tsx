import type { Metadata } from "next";
import Link from "next/link";
import { GraduationCap, Users } from "lucide-react";
import { db } from "@/lib/db";
import { requireTeacher } from "@/lib/guards";
import { EmptyState } from "@/components/shared/empty-state";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { ActiveBadge } from "@/components/shared/status-badges";
import { faNumber } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "هنرجویان من" };

export default async function TeacherStudentsPage() {
  const teacher = await requireTeacher();

  // هنرجویان دوره‌های تخصیص‌یافته — گروه‌بندی بر اساس دوره
  const courses = await db.course.findMany({
    where: { teacherCourses: { some: { teacherId: teacher.id } } },
    orderBy: { createdAt: "desc" },
    include: {
      enrollments: {
        include: {
          // شماره تماس عمداً انتخاب نمی‌شود — مدرس به آن دسترسی ندارد
          student: { select: { id: true, fullName: true, username: true, isActive: true } },
        },
      },
    },
  });

  const allStudents = new Map<
    number,
    { fullName: string; username: string; isActive: boolean; courses: string[] }
  >();
  for (const course of courses) {
    for (const e of course.enrollments) {
      const entry = allStudents.get(e.student.id) ?? {
        fullName: e.student.fullName,
        username: e.student.username,
        isActive: e.student.isActive,
        courses: [],
      };
      entry.courses.push(course.title);
      allStudents.set(e.student.id, entry);
    }
  }

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-extrabold text-slate-900">هنرجویان من</h1>
        <p className="text-sm text-slate-500">
          هنرجویان ثبت‌نام‌شده در دوره‌های تخصیص‌یافته به شما ({faNumber(allStudents.size)} نفر)
        </p>
      </header>

      {allStudents.size === 0 ? (
        <EmptyState
          icon={GraduationCap}
          title="هنوز هنرجویی در دوره‌های شما ثبت‌نام نشده است"
          description="وقتی مدیریت، هنرجویی را به دوره‌های شما اضافه کند، این‌جا فهرست می‌شود."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {[...allStudents.entries()].map(([id, student]) => (
            <Card key={id} className="flex items-center gap-4 p-4">
              <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-brand-gradient text-base font-bold text-white">
                {student.fullName.trim().charAt(0) || "؟"}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="truncate font-bold text-slate-800">{student.fullName}</p>
                  <ActiveBadge isActive={student.isActive} />
                </div>
                <p dir="ltr" className="mt-0.5 truncate text-start font-mono text-[11px] text-slate-400">
                  {student.username}
                </p>
                <div className="mt-2 flex flex-wrap gap-1">
                  {student.courses.map((title) => (
                    <span
                      key={title}
                      className="truncate rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-semibold text-violet-700"
                    >
                      {title}
                    </span>
                  ))}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <p className="flex items-center gap-2 text-xs leading-relaxed text-slate-400">
        <Users className="size-3.5" />
        برای مشاهده جلسات هر دوره به{" "}
        <Link href="/teacher/sessions" className="font-bold text-violet-500 hover:text-violet-700">
          جلسات و جزوه‌ها
        </Link>{" "}
        مراجعه کنید.
      </p>
    </div>
  );
}
