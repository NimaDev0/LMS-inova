import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowLeft,
  BookOpen,
  BookOpenCheck,
  CalendarCheck,
  ClipboardList,
  Clock,
  Eye,
  Layers,
  LifeBuoy,
  ListOrdered,
  RotateCcw,
  Sparkles,
  Users,
} from "lucide-react";
import { db } from "@/lib/db";
import { requireTeacher } from "@/lib/guards";
import {
  getTeacherGroupPairs,
  teacherGroupAssignmentScope,
  teacherGroupSessionScope,
  teacherTicketScopeWhere,
} from "@/lib/course-groups";
import { StatCard } from "@/components/shared/stat-card";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ActiveBadge } from "@/components/shared/status-badges";
import { faNumber, excerpt } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "داشبورد مدرس" };

export default async function TeacherDashboardPage() {
  const teacher = await requireTeacher();

  // آپدیت ۲۴ — همه آمار داشبورد فقط از گروه‌های تخصیص‌یافته به همین مدرس
  const groupPairs = await getTeacherGroupPairs(teacher.id);
  const groupIds = [...new Set(groupPairs.map((pair) => pair.groupId))];
  const courseIds = [...new Set(groupPairs.map((pair) => pair.courseId))];
  const groupCourse = new Map(groupPairs.map((pair) => [pair.groupId, pair.courseId]));

  const [courseRows, sessionGroups, enrollmentGroups, distinctStudents, openTickets] =
    await Promise.all([
      courseIds.length
        ? db.course.findMany({
            where: { id: { in: courseIds } },
            orderBy: { createdAt: "desc" },
            select: { id: true, title: true, description: true, isActive: true },
          })
        : Promise.resolve([]),
      groupIds.length
        ? db.session.groupBy({
            by: ["groupId"],
            where: { groupId: { in: groupIds } },
            _count: { _all: true },
          })
        : Promise.resolve([]),
      groupIds.length
        ? db.courseEnrollment.groupBy({
            by: ["groupId"],
            where: { groupId: { in: groupIds } },
            _count: { _all: true },
          })
        : Promise.resolve([]),
      db.courseEnrollment.findMany({
        where: { groupId: { in: groupIds } },
        select: { studentId: true },
        distinct: ["studentId"],
      }),
      db.ticket.count({ where: { ...teacherTicketScopeWhere(teacher.id), status: "OPEN" } }),
    ]);

  const sessionsByCourse = new Map<number, number>();
  for (const row of sessionGroups) {
    const courseId = row.groupId ? groupCourse.get(row.groupId) : null;
    if (courseId) sessionsByCourse.set(courseId, (sessionsByCourse.get(courseId) ?? 0) + row._count._all);
  }
  const enrollmentsByCourse = new Map<number, number>();
  for (const row of enrollmentGroups) {
    const courseId = row.groupId ? groupCourse.get(row.groupId) : null;
    if (courseId) enrollmentsByCourse.set(courseId, (enrollmentsByCourse.get(courseId) ?? 0) + row._count._all);
  }

  const myCourses = courseRows.map((course) => ({
    ...course,
    _count: {
      sessions: sessionsByCourse.get(course.id) ?? 0,
      enrollments: enrollmentsByCourse.get(course.id) ?? 0,
    },
  }));

  const sessionsCount = myCourses.reduce((sum, c) => sum + c._count.sessions, 0);

  const [activeAssignments, pendingSubmissions, revisionSubmissions] = await Promise.all([
    db.assignment.count({
      where: {
        ...teacherGroupAssignmentScope(teacher.id),
        isActive: true,
        isArchived: false,
        publishedAt: { lte: new Date() },
      },
    }),
    db.submission.count({
      where: {
        assignment: teacherGroupAssignmentScope(teacher.id),
        status: "SUBMITTED",
      },
    }),
    db.submission.count({
      where: {
        assignment: teacherGroupAssignmentScope(teacher.id),
        status: "NEEDS_REVISION",
      },
    }),
  ]);

  return (
    <div className="teacher-page teacher-overview">
      {/* خوشامدگویی */}
      <section className="teacher-hero rise">
        <div className="teacher-hero-inner">
          <div className="space-y-2">
            <p className="flex items-center gap-2 text-xs font-semibold text-white/95">
              <Sparkles className="size-3.5" aria-hidden="true" />
              پنل مدرس اینوا
            </p>
            <h1 className="text-2xl font-black sm:text-3xl">{teacher.fullName} عزیز</h1>
            <p className="text-sm leading-7 text-white/95">
              {myCourses.length > 0
                ? `${faNumber(groupIds.length)} گروه در ${faNumber(myCourses.length)} دوره، ${faNumber(
                    distinctStudents.length
                  )} هنرجو و ${faNumber(pendingSubmissions)} پاسخ در انتظار ارزیابی.`
                : "هنوز دوره‌ای به شما تخصیص نیافته است."}
            </p>
          </div>
          <div className="teacher-hero-actions">
            <Link href="/teacher/assignments">
              <ClipboardList className="size-4" aria-hidden="true" />
              ارزیابی تکالیف
            </Link>
            <Link href="/teacher/attendance">
              <CalendarCheck className="size-4" aria-hidden="true" />
              حضور و غیاب
            </Link>
            <Link href="/teacher/tickets">
              <LifeBuoy className="size-4" aria-hidden="true" />
              پیام‌ها
            </Link>
          </div>
        </div>
      </section>

      <section className="teacher-metrics">
        <StatCard icon={BookOpen} value={faNumber(groupIds.length)} label="گروه اختصاص‌یافته" tone="cyan" index={0} />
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

      <section className="teacher-review">
        <div className="teacher-row">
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
        <div className="teacher-review-stats">
          <StatCard icon={ClipboardList} value={faNumber(activeAssignments)} label="تکلیف فعال" tone="cyan" index={0} />
          <StatCard icon={Clock} value={faNumber(pendingSubmissions)} label="در انتظار ارزیابی" tone="amber" index={1} />
          <StatCard icon={RotateCcw} value={faNumber(revisionSubmissions)} label="نیازمند اصلاح" tone="blue" index={2} />
        </div>
      </section>

      <section className="space-y-4">
        <div className="teacher-row">
          <h2 className="flex items-center gap-2 text-lg font-bold text-foreground">
            <BookOpen className="size-4 text-primary" aria-hidden="true" />
            دوره‌های من
          </h2>
          <Button asChild variant="ghost" size="sm">
            <Link href="/teacher/courses">
              <Eye className="size-4" aria-hidden="true" />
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
          <div className="teacher-grid">
            {myCourses.slice(0, 6).map((course, index) => (
              <Card
                key={course.id}
                interactive
                style={{ "--i": index } as React.CSSProperties}
                className="teacher-course rise"
              >
                <div className="teacher-course-title">
                  <span className="teacher-glyph" aria-hidden="true">
                    <BookOpen className="size-5" />
                  </span>
                  <h3 className="min-w-0 flex-1 text-base font-bold text-foreground">
                    {course.title}
                  </h3>
                  <ActiveBadge isActive={course.isActive} />
                </div>
                {course.description ? (
                  <p className="teacher-course-description">
                    {excerpt(course.description, 100)}
                  </p>
                ) : null}
                <div className="teacher-course-meta">
                  <span className="flex items-center gap-1.5">
                    <Layers className="size-3.5 text-primary" aria-hidden="true" />
                    {faNumber(course._count.sessions)} جلسه
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Users className="size-3.5 text-info" aria-hidden="true" />
                    {faNumber(course._count.enrollments)} هنرجو
                  </span>
                </div>
                <div className="teacher-course-actions">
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

      <section className="teacher-shortcuts">
        <Card interactive className="teacher-shortcut">
          <span className="teacher-glyph text-primary" aria-hidden="true">
            <ListOrdered className="size-5" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-bold text-foreground">جلسات و جزوه‌ها</p>
            <p className="teacher-shortcut-description">
              فهرست همه جلسات دوره‌های شما و مدیریت محتوای آموزشی هر جلسه
            </p>
            <Button asChild variant="gradient" size="sm" className="self-start">
              <Link href="/teacher/sessions">مدیریت جلسات</Link>
            </Button>
          </div>
        </Card>

        <Card interactive className="teacher-shortcut">
          <span className="teacher-glyph text-warning" aria-hidden="true">
            <LifeBuoy className="size-5" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-bold text-foreground">پیام‌های پشتیبانی</p>
            <p className="teacher-shortcut-description">
              {openTickets > 0
                ? `${faNumber(openTickets)} پیام در انتظار پاسخ شماست.`
                : "در حال حاضر پیام بی‌پاسخی ندارید."}
            </p>
            <Button asChild variant="outline" size="sm" className="self-start">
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
