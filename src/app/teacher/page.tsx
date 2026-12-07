import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowLeft,
  BookOpen,
  BookOpenCheck,
  CalendarCheck,
  ClipboardList,
  Clock,
  Layers,
  LifeBuoy,
  ListOrdered,
  RotateCcw,
  Sparkles,
  Users,
} from "lucide-react";
import { db } from "@/lib/db";
import { requireTeacher } from "@/lib/guards";
import { StatCard } from "@/components/shared/stat-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ActiveBadge } from "@/components/shared/status-badges";
import { faNumber, excerpt } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "داشبورد مدرس" };

export default async function TeacherDashboardPage() {
  const teacher = await requireTeacher();

  const myCourses = await db.course.findMany({
    where: { teacherCourses: { some: { teacherId: teacher.id } } },
    orderBy: { createdAt: "desc" },
    include: {
      _count: { select: { sessions: true, enrollments: true } },
    },
  });

  const distinctStudents = await db.courseEnrollment.findMany({
    where: { course: { teacherCourses: { some: { teacherId: teacher.id } } } },
    select: { studentId: true },
    distinct: ["studentId"],
  });

  const sessionsCount = myCourses.reduce((sum, c) => sum + c._count.sessions, 0);
  const openTickets = await db.ticket.count({
    where: { teacherId: teacher.id, status: "OPEN" },
  });

  const myCourseIds = myCourses.map((course) => course.id);
  const [activeAssignments, pendingSubmissions, revisionSubmissions] = await Promise.all([
    db.assignment.count({
      where: {
        courseId: { in: myCourseIds },
        isActive: true,
        isArchived: false,
        publishedAt: { lte: new Date() },
      },
    }),
    db.submission.count({
      where: {
        assignment: { courseId: { in: myCourseIds }, isArchived: false },
        status: "SUBMITTED",
      },
    }),
    db.submission.count({
      where: {
        assignment: { courseId: { in: myCourseIds }, isArchived: false },
        status: "NEEDS_REVISION",
      },
    }),
  ]);

  return (
    <div className="space-y-7">
      {/* خوشامدگویی */}
      <section className="rise neu-raised-lg relative overflow-hidden rounded-3xl bg-brand-gradient p-6 text-white sm:p-8">
        <div className="absolute inset-0 bg-dots opacity-70" aria-hidden="true" />
        <div
          className="absolute -bottom-24 -start-10 size-60 rounded-full bg-white/15 blur-3xl"
          aria-hidden="true"
        />
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-2">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-white/85">
              <Sparkles className="size-3.5" aria-hidden="true" />
              پنل مدرس اینوا
            </p>
            <h1 className="text-2xl font-extrabold sm:text-3xl">{teacher.fullName} عزیز</h1>
            <p className="max-w-xl text-sm leading-relaxed text-white/85">
              {myCourses.length > 0
                ? `${faNumber(myCourses.length)} دوره، ${faNumber(
                    distinctStudents.length
                  )} هنرجو و ${faNumber(pendingSubmissions)} پاسخ در انتظار ارزیابی.`
                : "هنوز دوره‌ای به شما تخصیص نیافته است."}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/teacher/assignments"
              className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-xs font-bold text-[#4a34c4] transition-transform duration-150 hover:bg-white/90 active:scale-[0.97]"
            >
              <ClipboardList className="size-4" aria-hidden="true" />
              ارزیابی تکالیف
            </Link>
            <Link
              href="/teacher/attendance"
              className="inline-flex items-center gap-2 rounded-xl bg-white/15 px-4 py-2 text-xs font-bold text-white backdrop-blur transition-colors hover:bg-white/25"
            >
              <CalendarCheck className="size-4" aria-hidden="true" />
              حضور و غیاب
            </Link>
            <Link
              href="/teacher/tickets"
              className="inline-flex items-center gap-2 rounded-xl bg-white/15 px-4 py-2 text-xs font-bold text-white backdrop-blur transition-colors hover:bg-white/25"
            >
              <LifeBuoy className="size-4" aria-hidden="true" />
              پیام‌ها
            </Link>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={BookOpen} value={faNumber(myCourses.length)} label="دوره اختصاص‌یافته" tone="violet" index={0} />
        <StatCard
          icon={Users}
          value={faNumber(distinctStudents.length)}
          label="هنرجوی دوره‌های من"
          tone="blue"
          index={1}
        />
        <StatCard icon={Layers} value={faNumber(sessionsCount)} label="جلسه آموزشی" tone="emerald" index={2} />
        <StatCard
          icon={LifeBuoy}
          value={faNumber(openTickets)}
          label="پیام جدید / پاسخ‌داده‌نشده"
          tone="amber"
          index={3}
        />
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-lg font-bold text-foreground">
            <ClipboardList className="size-4 text-primary" aria-hidden="true" />
            تکالیف و ارزیابی
          </h2>
          <Button asChild variant="ghost" size="sm">
            <Link href="/teacher/assignments">
              مدیریت تکالیف
              <ArrowLeft />
            </Link>
          </Button>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <StatCard icon={ClipboardList} value={faNumber(activeAssignments)} label="تکلیف فعال" tone="violet" index={0} />
          <StatCard icon={Clock} value={faNumber(pendingSubmissions)} label="در انتظار ارزیابی" tone="amber" index={1} />
          <StatCard icon={RotateCcw} value={faNumber(revisionSubmissions)} label="نیازمند اصلاح" tone="blue" index={2} />
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-lg font-bold text-foreground">
            <BookOpen className="size-4 text-primary" aria-hidden="true" />
            دوره‌های من
          </h2>
          <Button asChild variant="ghost" size="sm">
            <Link href="/teacher/courses">
              مشاهده همه
              <ArrowLeft />
            </Link>
          </Button>
        </div>

        {myCourses.length === 0 ? (
          <Card>
            <CardContent className="flex flex-col items-center gap-2 p-10 text-center">
              <span className="icon-tile size-12 bg-brand-gradient text-white" aria-hidden="true">
                <BookOpen className="size-6" />
              </span>
              <p className="font-bold text-foreground">هنوز دوره‌ای به شما تخصیص نیافته است</p>
              <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">
                به‌محض اینکه مدیریت مرکز شما را به دوره‌ای اختصاص دهد، این‌جا نمایش داده می‌شود.
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {myCourses.map((course, index) => (
              <Card
                key={course.id}
                interactive
                style={{ "--i": index } as React.CSSProperties}
                className="rise relative flex flex-col overflow-hidden p-5"
              >
                <span
                  className="absolute inset-x-0 top-0 h-1 bg-brand-gradient"
                  aria-hidden="true"
                />
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-[15px] font-bold leading-snug text-foreground">
                    {course.title}
                  </h3>
                  <ActiveBadge isActive={course.isActive} />
                </div>
                {course.description ? (
                  <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                    {excerpt(course.description, 100)}
                  </p>
                ) : null}
                <div className="mt-3 flex flex-wrap items-center gap-3 text-[11px] font-semibold text-muted-foreground">
                  <span className="flex items-center gap-1.5">
                    <Layers className="size-3.5 text-primary" aria-hidden="true" />
                    {faNumber(course._count.sessions)} جلسه
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Users className="size-3.5 text-info" aria-hidden="true" />
                    {faNumber(course._count.enrollments)} هنرجو
                  </span>
                </div>
                <div className="mt-4 flex items-center gap-2 border-t border-border/70 pt-3">
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/teacher/courses/${course.id}`}>مدیریت دوره</Link>
                  </Button>
                  <Button asChild variant="ghost" size="sm">
                    <Link href={`/teacher/courses/${course.id}/sessions`}>
                      <ListOrdered />
                      جلسات
                    </Link>
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <Card interactive className="flex items-start gap-3 p-5">
          <span
            className="icon-tile size-11 shrink-0 bg-[linear-gradient(140deg,#6aa4ff,#3574e8)] text-white"
            aria-hidden="true"
          >
            <ListOrdered className="size-5" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-bold text-foreground">جلسات و جزوه‌ها</p>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              فهرست همه جلسات دوره‌های شما و مدیریت محتوای آموزشی هر جلسه
            </p>
            <Button asChild variant="gradient" size="sm" className="mt-3">
              <Link href="/teacher/sessions">مدیریت جلسات</Link>
            </Button>
          </div>
        </Card>

        <Card interactive className="flex items-start gap-3 p-5">
          <span
            className="icon-tile size-11 shrink-0 bg-[linear-gradient(140deg,#ffcf68,#e39a1c)] text-white"
            aria-hidden="true"
          >
            <LifeBuoy className="size-5" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-bold text-foreground">پیام‌های پشتیبانی</p>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              {openTickets > 0
                ? `${faNumber(openTickets)} پیام در انتظار پاسخ شماست.`
                : "در حال حاضر پیام بی‌پاسخی ندارید."}
            </p>
            <Button asChild variant="outline" size="sm" className="mt-3">
              <Link href="/teacher/tickets">
                <BookOpenCheck />
                پیام‌ها
              </Link>
            </Button>
          </div>
        </Card>
      </section>
    </div>
  );
}
