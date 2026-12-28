import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, Layers, CalendarX2 } from "lucide-react";
import { db } from "@/lib/db";
import { requireStudent } from "@/lib/guards";
import { EmptyState } from "@/components/shared/empty-state";
import { faNumber, formatJalaliDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const courseId = Number(id);
  if (!Number.isInteger(courseId)) return { title: "دوره" };
  const student = await requireStudent();
  const course = await db.course.findFirst({
    where: {
      id: courseId,
      isActive: true,
      enrollments: { some: { studentId: student.id } },
    },
    select: { title: true },
  });
  return { title: course?.title ?? "دوره" };
}

export default async function StudentCourseDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const student = await requireStudent();
  const { id } = await params;
  const courseId = Number(id);
  if (!Number.isInteger(courseId) || courseId <= 0) notFound();

  // کنترل دسترسی: فقط دوره‌های فعالِ این هنرجو
  const course = await db.course.findFirst({
    where: {
      id: courseId,
      isActive: true,
      enrollments: { some: { studentId: student.id } },
    },
    include: {
      enrollments: {
        where: { studentId: student.id },
        select: { group: { select: { code: true } } },
      },
      sessions: {
        // فقط جلسات گروه (ترم) همین هنرجو؛ جلسات قدیمی بدون گروه هم می‌مانند
        where: {
          OR: [
            { groupId: null },
            { group: { enrollments: { some: { studentId: student.id } } } },
          ],
        },
        orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
        include: { _count: { select: { materials: true } } },
      },
    },
  });
  if (!course) notFound();

  const groupCode = course.enrollments[0]?.group?.code ?? null;

  return (
    <div className="student-page student-lessons">
      <nav className="panel-crumbs" aria-label="مسیر صفحه">
        <Link href="/dashboard/courses">دوره‌های من</Link>
        <span aria-current="page">
          <ChevronLeft aria-hidden="true" />
          {course.title}
        </span>
      </nav>

      <header className="student-heading">
        <h1>
          {course.title}
          {groupCode ? (
            <span className="ms-2 rounded-full bg-info/10 px-2.5 py-1 align-middle text-xs font-bold text-info">
              گروه {groupCode}
            </span>
          ) : null}
        </h1>
        {course.description ? (
          <p className="max-w-3xl text-sm leading-7 text-muted-foreground">{course.description}</p>
        ) : null}
      </header>

      <section className="space-y-3">
        <h2 className="flex items-center gap-2 text-lg font-bold text-foreground">
          <Layers className="size-5 text-primary" />
          جلسات دوره
        </h2>

        {course.sessions.length === 0 ? (
          <EmptyState
            icon={CalendarX2}
            title="هنوز جلسه‌ای برای این دوره ثبت نشده است"
            description="محتوای جلسات به‌زودی توسط مدیریت منتشر می‌شود."
          />
        ) : (
          <div className="space-y-3">
            {course.sessions.map((session, index) => (
              <Link
                key={session.id}
                href={`/dashboard/sessions/${session.id}`}
                className="student-lesson group card-lift"
              >
                <span className="student-lesson-number">
                  {faNumber(index + 1)}
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="font-bold leading-7 text-foreground">{session.title}</h3>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span>{formatJalaliDate(session.createdAt)}</span>
                    <span>{faNumber(session._count.materials)} محتوای آموزشی</span>
                  </div>
                </div>
                <ChevronLeft className="size-5 shrink-0 text-muted-foreground transition-all group-hover:-translate-x-1 group-hover:text-primary" />
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
