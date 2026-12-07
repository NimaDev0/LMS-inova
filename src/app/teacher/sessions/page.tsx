import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ListOrdered, FolderOpen, PlusCircle } from "lucide-react";
import { db } from "@/lib/db";
import { requireTeacher } from "@/lib/guards";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { faNumber } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "جلسات و جزوه‌ها" };

export default async function TeacherAllSessionsPage() {
  const teacher = await requireTeacher();

  // همه جلسات دوره‌های تخصیص‌یافته — گروه‌بنی بر اساس دوره
  const courses = await db.course.findMany({
    where: { teacherCourses: { some: { teacherId: teacher.id } } },
    orderBy: { createdAt: "desc" },
    include: {
      sessions: {
        orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
        include: { _count: { select: { materials: true } } },
      },
    },
  });

  const totalSessions = courses.reduce((sum, c) => sum + c.sessions.length, 0);

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-extrabold text-slate-900">جلسات و جزوه‌ها</h1>
        <p className="text-sm text-slate-500">
          نمای یکپارچه جلسات همه دوره‌های شما و دسترسی سریع به مدیریت محتوای هر جلسه
          {totalSessions > 0 ? ` (${faNumber(totalSessions)} جلسه)` : ""}
        </p>
      </header>

      {courses.length === 0 || totalSessions === 0 ? (
        <EmptyState
          icon={ListOrdered}
          title="هنوز جلسه‌ای برای دوره‌های شما ثبت نشده است"
          description="از صفحه دوره‌های خود، جلسه جدید بسازید و جزوه‌ها و ویدیوهای آن را بارگذاری کنید."
          action={
            <Button asChild variant="gradient" size="sm">
              <Link href="/teacher/courses">رفتن به دوره‌های من</Link>
            </Button>
          }
        />
      ) : (
        <div className="space-y-8">
          {courses
            .filter((c) => c.sessions.length > 0)
            .map((course) => (
              <section key={course.id} className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg font-bold text-slate-900">{course.title}</h2>
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/teacher/courses/${course.id}/sessions`}>
                      <PlusCircle />
                      مدیریت جلسات دوره
                    </Link>
                  </Button>
                </div>
                <div className="space-y-2.5">
                  {course.sessions.map((session, index) => (
                    <Link
                      key={session.id}
                      href={`/teacher/courses/${course.id}/sessions/${session.id}`}
                      className="group flex min-w-0 items-center gap-4 rounded-xl border border-border bg-card p-4 shadow-soft transition-all hover:-translate-y-0.5 hover:border-violet-200 hover:shadow-soft-lg"
                    >
                      <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-base font-extrabold text-violet-600 transition-colors group-hover:bg-brand-gradient group-hover:text-white">
                        {faNumber(index + 1)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <h3 className="truncate font-bold text-slate-800">{session.title}</h3>
                        <p className="mt-1 flex items-center gap-1 text-xs text-slate-400">
                          <FolderOpen className="size-3.5" />
                          {faNumber(session._count.materials)} محتوای آموزشی
                        </p>
                      </div>
                      <ChevronLeft className="size-5 shrink-0 text-slate-300 transition-all group-hover:-translate-x-1 group-hover:text-violet-500" />
                    </Link>
                  ))}
                </div>
              </section>
            ))}
        </div>
      )}
    </div>
  );
}
