import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ChevronLeft,
  ListOrdered,
  Users,
  BookOpen,
  LifeBuoy,
  GraduationCap,
} from "lucide-react";
import { db } from "@/lib/db";
import { requireTeacher } from "@/lib/guards";
import { getTeacherCourseGroupIds } from "@/lib/course-groups";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ActiveBadge } from "@/components/shared/status-badges";
import { faNumber } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "جزئیات دوره" };

export default async function TeacherCourseDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const teacher = await requireTeacher();
  const { id } = await params;
  const courseId = Number(id);
  if (!Number.isInteger(courseId) || courseId <= 0) notFound();

  // کنترل دسترسی: فقط دوره‌های تخصیص‌یافته به این مدرس (غیرمجاز → 404)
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
        orderBy: [{ letter: "asc" }, { term: "asc" }],
        select: { id: true, code: true, isActive: true },
      },
      sessions: {
        where: { groupId: { in: teacherGroupIds } },
        orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
        take: 5,
        select: { id: true, title: true, group: { select: { code: true } } },
      },
      enrollments: {
        where: { groupId: { in: teacherGroupIds } },
        include: {
          group: { select: { code: true } },
          // شماره تماس عمداً انتخاب نمی‌شود — مدرس هرگز آن را نمی‌بیند
          student: { select: { id: true, fullName: true, username: true, isActive: true } },
        },
      },
      _count: {
        select: {
          sessions: { where: { groupId: { in: teacherGroupIds } } },
          enrollments: { where: { groupId: { in: teacherGroupIds } } },
        },
      },
    },
  });
  if (!course) notFound();

  const courseTickets = await db.ticket.count({
    where: {
      courseId: course.id,
      teacherId: teacher.id,
    },
  });

  return (
    <div className="space-y-6">
      <nav className="flex items-center gap-1.5 text-sm font-medium text-slate-400">
        <Link href="/teacher/courses" className="transition-colors hover:text-violet-600">
          دوره‌های من
        </Link>
        <ChevronLeft className="size-4" />
        <span className="text-slate-700">{course.title}</span>
      </nav>

      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1.5">
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-extrabold text-slate-900">{course.title}</h1>
            {course.groups.map((group) => (
              <span
                key={group.id}
                className="rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-blue-700"
              >
                {group.code}
                {group.isActive ? "" : " (غیرفعال)"}
              </span>
            ))}
            <ActiveBadge isActive={course.isActive} />
          </div>
          {course.description ? (
            <p className="max-w-2xl text-sm leading-relaxed text-slate-500">
              {course.description}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="gradient">
            <Link href={`/teacher/courses/${course.id}/sessions`}>
              <ListOrdered />
              مدیریت جلسات و جزوه‌ها
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link href={`/teacher/tickets?courseId=${course.id}`}>
              <LifeBuoy />
              پیام‌های این دوره
            </Link>
          </Button>
        </div>
      </header>

      <div className="grid gap-5 lg:grid-cols-3">
        {/* آمار دوره */}
        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <BookOpen className="size-4 text-violet-500" />
              وضعیت دوره
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-slate-500">تعداد جلسات</span>
              <span className="font-bold text-slate-800">{faNumber(course._count.sessions)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">هنرجویان دوره</span>
              <span className="font-bold text-slate-800">{faNumber(course.enrollments.length)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">پیام‌های من در این دوره</span>
              <span className="font-bold text-slate-800">{faNumber(courseTickets)}</span>
            </div>
            {course.sessions.length > 0 ? (
              <div className="border-t border-border pt-3">
                <p className="mb-2 text-xs font-bold text-slate-400">جلسات نخست:</p>
                <ul className="space-y-1.5">
                  {course.sessions.map((s, i) => (
                    <li key={s.id} className="flex items-center gap-2 text-sm text-slate-600">
                      <span className="flex size-6 items-center justify-center rounded-md bg-slate-100 text-[11px] font-bold text-slate-500">
                        {faNumber(i + 1)}
                      </span>
                      <span className="truncate">{s.title}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </CardContent>
        </Card>

        {/* هنرجویان دوره — بدون شماره تماس */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <Users className="size-4 text-blue-500" />
              هنرجویان این دوره
            </CardTitle>
            <CardDescription>
              {faNumber(course.enrollments.length)} هنرجو در این دوره ثبت‌نام کرده است
            </CardDescription>
          </CardHeader>
          <CardContent>
            {course.enrollments.length === 0 ? (
              <p className="rounded-lg bg-slate-50 px-4 py-6 text-center text-sm text-slate-400">
                هنوز هنرجویی در این دوره ثبت‌نام نشده است.
              </p>
            ) : (
              <ul className="grid gap-2 sm:grid-cols-2">
                {course.enrollments.map((e) => (
                  <li
                    key={e.student.id}
                    className="flex items-center gap-3 rounded-lg border border-border px-3.5 py-2.5"
                  >
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-violet-50 text-sm font-bold text-violet-600">
                      {e.student.fullName.trim().charAt(0) || "؟"}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-slate-800">
                        {e.student.fullName}
                      </p>
                      <p dir="ltr" className="truncate text-start text-[11px] text-slate-400">
                        {e.student.username}
                      </p>
                    </div>
                    {!e.student.isActive ? (
                      <span className="text-[11px] font-bold text-amber-600">غیرفعال</span>
                    ) : (
                      <GraduationCap className="size-4 shrink-0 text-slate-300" />
                    )}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
