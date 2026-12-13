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
    <div className="space-y-6">
      <nav className="flex items-center gap-1.5 text-sm font-medium text-slate-400">
        <Link href="/dashboard/courses" className="transition-colors hover:text-violet-600">
          دوره‌های من
        </Link>
        <ChevronLeft className="size-4" />
        <span className="text-slate-700">{course.title}</span>
      </nav>

      <header className="space-y-2">
        <h1 className="text-2xl font-extrabold text-slate-900">
          {course.title}
          {groupCode ? (
            <span className="ms-2 rounded-full bg-blue-50 px-2.5 py-1 align-middle text-xs font-bold text-blue-700">
              گروه {groupCode}
            </span>
          ) : null}
        </h1>
        {course.description ? (
          <p className="max-w-3xl text-sm leading-7 text-slate-500">{course.description}</p>
        ) : null}
      </header>

      <section className="space-y-3">
        <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
          <Layers className="size-5 text-violet-500" />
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
                className="group flex min-w-0 items-center gap-4 rounded-xl border border-border bg-card p-4 shadow-soft transition-all hover:-translate-y-0.5 hover:border-violet-200 hover:shadow-soft-lg"
              >
                <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-base font-extrabold text-violet-600 transition-colors group-hover:bg-brand-gradient group-hover:text-white">
                  {faNumber(index + 1)}
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="truncate font-bold text-slate-800">{session.title}</h3>
                  <div className="mt-1 flex items-center gap-3 text-xs text-slate-400">
                    <span>{formatJalaliDate(session.createdAt)}</span>
                    <span>{faNumber(session._count.materials)} محتوای آموزشی</span>
                  </div>
                </div>
                <ChevronLeft className="size-5 shrink-0 text-slate-300 transition-all group-hover:-translate-x-1 group-hover:text-violet-500" />
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
