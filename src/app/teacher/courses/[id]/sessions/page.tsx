import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, CalendarPlus } from "lucide-react";
import { db } from "@/lib/db";
import { requireTeacher } from "@/lib/guards";
import { getTeacherCourseGroupIds } from "@/lib/course-groups";
import { EmptyState } from "@/components/shared/empty-state";
import { CreateSessionDialog, SessionRow } from "@/components/course-management/sessions-ui";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "مدیریت جلسات" };

export default async function TeacherSessionsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const teacher = await requireTeacher();
  const { id } = await params;
  const courseId = Number(id);
  if (!Number.isInteger(courseId) || courseId <= 0) notFound();

  // کنترل دسترسی: فقط دوره‌های تخصیص‌یافته به این مدرس
  const teacherGroupIds = await getTeacherCourseGroupIds(teacher.id, courseId);
  if (teacherGroupIds.length === 0) notFound();

  const course = await db.course.findFirst({
    where: {
      id: courseId,
      teacherCourses: { some: { teacherId: teacher.id } },
    },
    include: {
      groups: {
        where: { id: { in: teacherGroupIds } },
        orderBy: [{ letter: "asc" }, { term: "asc" }, { id: "asc" }],
        select: { id: true, code: true, isActive: true },
      },
      sessions: {
        where: { groupId: { in: teacherGroupIds } },
        orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
        include: {
          _count: { select: { materials: true } },
          group: { select: { code: true } },
        },
      },
    },
  });
  if (!course) notFound();

  return (
    <div className="space-y-6">
      <nav className="flex flex-wrap items-center gap-1.5 text-sm font-medium text-slate-400">
        <Link href="/teacher/courses" className="transition-colors hover:text-violet-600">
          دوره‌های من
        </Link>
        <ChevronLeft className="size-4" />
        <Link
          href={`/teacher/courses/${course.id}`}
          className="transition-colors hover:text-violet-600"
        >
          {course.title}
        </Link>
        <ChevronLeft className="size-4" />
        <span className="text-slate-700">جلسات</span>
      </nav>

      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-extrabold text-slate-900">جلسات دوره</h1>
          <p className="text-sm text-slate-500">
            ساخت جلسات، چینش ترتیب و مدیریت محتوای آموزشی هر جلسه
          </p>
        </div>
        <CreateSessionDialog
          courseId={course.id}
          groups={course.groups}
          categories={[
            ...new Set(
              course.sessions
                .map((session) => session.category)
                .filter((value): value is string => Boolean(value))
            ),
          ]}
        />
      </header>

      {course.sessions.length === 0 ? (
        <EmptyState
          icon={CalendarPlus}
          title="این دوره هنوز جلسه‌ای ندارد"
          description="نخستین جلسه را بسازید تا بتوانید جزوه‌ها و ویدیوهای آن را بارگذاری کنید."
        />
      ) : (
        <div className="space-y-3">
          {course.sessions.map((session, index) => (
            <SessionRow
              key={session.id}
              courseId={course.id}
              basePath={`/teacher/courses/${course.id}/sessions`}
              index={index}
              total={course.sessions.length}
              session={{
                id: session.id,
                title: session.title,
                description: session.description,
                category: session.category,
                groupId: session.groupId,
                groupCode: session.group?.code ?? null,
                materialsCount: session._count.materials,
                createdAt: session.createdAt.toISOString(),
              }}
              categories={[
                ...new Set(
                  course.sessions
                    .map((row) => row.category)
                    .filter((value): value is string => Boolean(value))
                ),
              ]}
            />
          ))}
        </div>
      )}
    </div>
  );
}
