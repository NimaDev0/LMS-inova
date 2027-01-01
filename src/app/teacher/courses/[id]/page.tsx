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
        select: {
          id: true, code: true, isActive: true, sessionMinutes: true, totalSessions: true,
          _count: { select: { attendanceSessions: { where: { status: "COMPLETED" } } } },
        },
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
    <div className="teacher-page teacher-courses">
      <nav className="panel-crumbs" aria-label="مسیر صفحه">
        <Link href="/teacher/courses">دوره‌های من</Link>
        <span aria-current="page">
          <ChevronLeft aria-hidden="true" />
          {course.title}
        </span>
      </nav>

      <header className="teacher-heading teacher-row">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-3">
            <h1>{course.title}</h1>
            <ActiveBadge isActive={course.isActive} />
          </div>
          {course.description ? (
            <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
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

      <section aria-label="برنامه جلسات گروه‌ها" className="grid gap-3 lg:grid-cols-2">
        {course.groups.map(group => {
          const held = group._count.attendanceSessions;
          const total = group.totalSessions;
          return (
            <Card key={group.id} className="p-4">
              <h2 className="mb-3 font-bold">گروه {group.code}{group.isActive ? "" : " (غیرفعال)"}</h2>
              <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                {[
                  ["کل جلسات", total === null ? "تعیین نشده" : faNumber(total)],
                  ["برگزارشده", faNumber(held)],
                  ["باقی‌مانده", total === null ? "تعیین نشده" : faNumber(Math.max(0, total - held))],
                  ["هر جلسه", faNumber(group.sessionMinutes) + " دقیقه"],
                ].map(([label, value]) => (
                  <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt>
                    <dd className="mt-1 font-bold">{value}</dd></div>
                ))}
              </dl>
            </Card>
          );
        })}
      </section>

      <div className="grid min-w-0 gap-5 xl:grid-cols-3">
        {/* آمار دوره */}
        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <BookOpen className="size-4 text-primary" />
              وضعیت دوره
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">تعداد جلسات</span>
              <span className="font-bold text-foreground">{faNumber(course._count.sessions)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">هنرجویان دوره</span>
              <span className="font-bold text-foreground">{faNumber(course.enrollments.length)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">پیام‌های من در این دوره</span>
              <span className="font-bold text-foreground">{faNumber(courseTickets)}</span>
            </div>
            {course.sessions.length > 0 ? (
              <div className="border-t border-border pt-3">
                <p className="mb-2 text-xs font-bold text-muted-foreground">جلسات نخست:</p>
                <ul className="space-y-1.5">
                  {course.sessions.map((s, i) => (
                    <li key={s.id} className="flex items-center gap-2 text-sm text-secondary-foreground">
                      <span className="flex size-6 items-center justify-center rounded-md bg-surface-inset text-[11px] font-bold text-muted-foreground">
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
        <Card className="xl:col-span-2">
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
              <p className="rounded-lg bg-surface-inset px-4 py-6 text-center text-sm text-muted-foreground">
                هنوز هنرجویی در این دوره ثبت‌نام نشده است.
              </p>
            ) : (
              <ul className="grid gap-2 sm:grid-cols-2">
                {course.enrollments.map((e) => (
                  <li
                    key={e.student.id}
                    className="teacher-enrollment"
                  >
                    <span className="teacher-avatar">
                      {e.student.fullName.trim().charAt(0) || "؟"}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-foreground">
                        {e.student.fullName}
                      </p>
                      <p dir="ltr" className="truncate text-start text-[11px] text-muted-foreground">
                        {e.student.username}
                      </p>
                    </div>
                    {!e.student.isActive ? (
                      <span className="text-[11px] font-bold text-warning">غیرفعال</span>
                    ) : (
                      <GraduationCap className="size-4 shrink-0 text-muted-foreground" />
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
