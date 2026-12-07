import type { Metadata } from "next";
import Link from "next/link";
import { BookOpen, ChevronLeft, Layers, Users } from "lucide-react";
import { db } from "@/lib/db";
import { requireTeacher } from "@/lib/guards";
import { EmptyState } from "@/components/shared/empty-state";
import { ActiveBadge } from "@/components/shared/status-badges";
import { excerpt, faNumber } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "دوره‌های من" };

export default async function TeacherCoursesPage() {
  const teacher = await requireTeacher();

  // فقط دوره‌های اختصاص‌یافته به این مدرس
  const courses = await db.course.findMany({
    where: { teacherCourses: { some: { teacherId: teacher.id } } },
    orderBy: { createdAt: "desc" },
    include: { _count: { select: { sessions: true, enrollments: true } } },
  });

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-extrabold text-foreground">دوره‌های من</h1>
        <p className="text-sm text-muted-foreground">
          دوره‌هایی که مدیریت مرکز به شما تخصیص داده است
        </p>
      </header>

      {courses.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="هنوز دوره‌ای به شما تخصیص نیافته است"
          description="به‌محض تخصیص دوره از طرف مدیریت، این‌جا نمایش داده می‌شود."
        />
      ) : (
        <ul className="space-y-3">
          {courses.map((course) => (
            <li key={course.id}>
              <Link
                href={`/teacher/courses/${course.id}`}
                className="group flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-card p-4 shadow-soft transition-all hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-soft-lg sm:flex-row sm:items-center sm:gap-4 sm:p-5"
              >
                <div className="flex min-w-0 flex-1 items-start gap-3 sm:items-center sm:gap-4">
                  <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-gradient text-white sm:size-12">
                    <BookOpen className="size-5 sm:size-6" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="min-w-0 break-words text-[15px] font-bold leading-snug text-foreground sm:text-base">
                        {course.title}
                      </h2>
                      <ActiveBadge isActive={course.isActive} />
                    </div>
                    {course.description ? (
                      <p className="mt-1 line-clamp-3 break-words text-[13px] leading-relaxed text-muted-foreground sm:line-clamp-2 sm:text-sm">
                        {excerpt(course.description, 180)}
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 border-t border-border/70 pt-3 sm:shrink-0 sm:border-0 sm:pt-0">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-semibold text-muted-foreground">
                    <span className="flex items-center gap-1.5">
                      <Layers className="size-4 text-primary" aria-hidden="true" />
                      {faNumber(course._count.sessions)} جلسه
                    </span>
                    <span className="flex items-center gap-1.5">
                      <Users className="size-4 text-info" aria-hidden="true" />
                      {faNumber(course._count.enrollments)} هنرجو
                    </span>
                  </div>
                  <ChevronLeft
                    className="size-5 shrink-0 text-border-strong transition-all group-hover:-translate-x-1 group-hover:text-primary"
                    aria-hidden="true"
                  />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
