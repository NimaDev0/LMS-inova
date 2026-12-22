import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowLeft,
  Award,
  Bell,
  BookOpen,
  CalendarCheck,
  CheckCircle2,
  ChevronLeft,
  ClipboardList,
  Clock,
  FileQuestion,
  Flame,
  LifeBuoy,
  ShieldCheck,
  Target,
  TrendingUp,
  Trophy,
  XCircle,
} from "lucide-react";
import { db } from "@/lib/db";
import { requireStudent } from "@/lib/guards";
import { assignmentState, STUDENT_ASSIGNMENT_WHERE } from "@/lib/assignments";
import { getRanks, getStudentOverview } from "@/lib/gamification";
import { emptyAttendanceCounts } from "@/lib/attendance";
import { getStudentTicketCounts } from "@/lib/ticket-counts";
import { EmptyState } from "@/components/shared/empty-state";
import { StatCard } from "@/components/shared/stat-card";
import { BadgeIcon } from "@/components/gamification/badge-icon";
import { StudentCourseCard } from "@/components/student/course-card";
import { StudentDashboardHero } from "@/components/student/dashboard-hero";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { faNumber, formatJalaliDateTime } from "@/lib/utils";
import {
  groupTeacherAssignmentsSelect,
  selectPrimaryGroupTeacher,
} from "@/lib/student-course-teacher";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "داشبورد هنرجو" };

function countdownLabel(dueAt: Date): string {
  const diff = dueAt.getTime() - Date.now();
  if (diff <= 0) return "مهلت پایان یافته";
  const days = Math.floor(diff / 86_400_000);
  if (days >= 1) return `${faNumber(days)} روز مانده`;
  const hours = Math.max(1, Math.floor(diff / 3_600_000));
  return `${faNumber(hours)} ساعت مانده`;
}

export default async function StudentDashboardPage() {
  const student = await requireStudent();

  const courses = await db.course.findMany({
    where: {
      isActive: true,
      enrollments: { some: { studentId: student.id } },
    },
    orderBy: { createdAt: "desc" },
    include: {
      _count: { select: { sessions: true } },
      enrollments: {
        where: { studentId: student.id },
        select: {
          groupId: true,
          group: { select: groupTeacherAssignmentsSelect },
        },
      },
    },
  });

  const [assignments, attendanceGroups, overview, ranks, notifications, ticketCounts] =
    await Promise.all([
      db.assignment.findMany({
        where: STUDENT_ASSIGNMENT_WHERE(student.id),
        orderBy: [{ dueAt: "asc" }],
        take: 60,
        include: {
          course: { select: { title: true } },
          submissions: {
            where: { studentId: student.id },
            select: { status: true, lastSubmittedAt: true },
          },
        },
      }),
      db.attendanceRecord.groupBy({
        by: ["status"],
        where: { studentId: student.id },
        _count: { _all: true },
      }),
      getStudentOverview(student.id),
      getRanks(),
      db.notification.findMany({
        where: { userId: student.id },
        orderBy: { createdAt: "desc" },
        take: 4,
        select: { id: true, title: true, body: true, href: true, isRead: true, createdAt: true },
      }),
      // یک groupBy مشترک با Layout — قبلاً دو کوئری جدا روی Ticket بود
      getStudentTicketCounts(student.id),
    ]);

  const openTickets = ticketCounts.open;

  const attendance = emptyAttendanceCounts();
  for (const group of attendanceGroups) {
    if (group.status in attendance) {
      attendance[group.status as keyof typeof attendance] = group._count._all;
    }
  }

  const rows = assignments.map((assignment) => {
    const submission = assignment.submissions[0] ?? null;
    return {
      id: assignment.id,
      title: assignment.title,
      course: assignment.course.title,
      dueAt: assignment.dueAt,
      submissionStatus: submission?.status ?? null,
      state: assignmentState(assignment),
    };
  });

  const openRows = rows.filter(
    (row) => !row.submissionStatus && row.state === "OPEN"
  );
  const revisionRows = rows.filter((row) => row.submissionStatus === "NEEDS_REVISION");
  const upcoming = [...openRows, ...revisionRows]
    .sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime())
    .slice(0, 4);

  const colorByTitle = new Map(ranks.map((rank) => [rank.title, rank.color]));
  const rankColor = colorByTitle.get(overview.rankTitle) ?? "violet";
  const nextBadge = overview.badges.slice(-3).reverse();

  return (
    <div className="space-y-7">
      {/* Hero هنرجو — بازطراحی آپدیت ۰۵ */}
      <StudentDashboardHero
        fullName={student.fullName}
        coursesCount={courses.length}
        openAssignments={openRows.length}
        badgesCount={overview.badges.length}
        totalScore={overview.totalScore}
        rankTitle={overview.rankTitle}
        rankColor={rankColor}
        overallRank={overview.overallRank}
        overallTotalStudents={overview.overallTotalStudents}
      />

      {/* شاخص‌های سریع */}
      <section className="grid grid-cols-2 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          icon={BookOpen}
          tone="violet"
          value={faNumber(courses.length)}
          label="دوره فعال"
          index={0}
        />
        <StatCard
          icon={ClipboardList}
          tone="blue"
          value={faNumber(openRows.length)}
          label="تکلیف باز"
          index={1}
        />
        <StatCard
          icon={CalendarCheck}
          tone="emerald"
          value={faNumber(attendance.PRESENT)}
          label="جلسه حاضر"
          index={2}
        />
        <StatCard
          icon={Award}
          tone="amber"
          value={faNumber(overview.badges.length)}
          label="نشان کسب‌شده"
          index={3}
        />
      </section>

      {/* دوره‌ها */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-lg font-bold text-foreground">
            <BookOpen className="size-4 text-primary" aria-hidden="true" />
            دوره‌های من
          </h2>
          <Button asChild variant="ghost" size="sm">
            <Link href="/dashboard/courses">
              همه دوره‌ها
              <ArrowLeft />
            </Link>
          </Button>
        </div>

        {courses.length === 0 ? (
          <EmptyState
            icon={BookOpen}
            title="هنوز دوره‌ای به شما تخصیص نیافته است"
            description="به‌محض اینکه مدیریت مرکز شما را در دوره‌ای ثبت کند، اینجا نمایش داده می‌شود."
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {courses.slice(0, 6).map((course, index) => {
              const enrollment = course.enrollments[0] ?? null;
              const groupId = enrollment?.groupId ?? null;
              return (
                <StudentCourseCard
                  key={course.id}
                  index={index}
                  priority={index < 3}
                  course={{
                    id: course.id,
                    title: course.title,
                    description: course.description,
                    coverImage: course.coverImage,
                    sessionsCount: course._count.sessions,
                    teacherName: selectPrimaryGroupTeacher({
                      courseId: course.id,
                      groupId,
                      group: enrollment?.group ?? null,
                    }),
                  }}
                />
              );
            })}
          </div>
        )}
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* تکالیف */}
        <Card className="flex min-w-0 flex-col">
          <CardHeader className="flex-row items-center justify-between gap-2 pb-3">
            <CardTitle className="flex items-center gap-2 text-sm">
              <span className="icon-tile size-8 bg-[linear-gradient(140deg,#6aa4ff,#3574e8)] text-white">
                <ClipboardList className="size-4" />
              </span>
              تکالیف نزدیک
            </CardTitle>
            <Button asChild variant="ghost" size="sm">
              <Link href="/dashboard/assignments">
                همه
                <ChevronLeft />
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="flex-1">
            {upcoming.length === 0 ? (
              <p className="rounded-xl bg-surface-inset px-4 py-6 text-center text-xs font-medium text-muted-foreground">
                ✨ تکلیف بازی نداری؛ نفس راحت بکش
              </p>
            ) : (
              <ul className="space-y-2.5">
                {upcoming.map((row) => (
                  <li key={row.id}>
                    <Link
                      href={`/dashboard/assignments/${row.id}`}
                      className="group flex items-center gap-3 rounded-xl border border-border/70 bg-card p-3 transition-[border-color,background-color,transform] duration-150 hover:-translate-y-0.5 hover:border-primary/40"
                    >
                      <span
                        className={`icon-tile size-9 shrink-0 ${
                          row.submissionStatus === "NEEDS_REVISION"
                            ? "bg-[linear-gradient(140deg,#ff8fa2,#e0405c)] text-white"
                            : "bg-[linear-gradient(140deg,#8f74ff,#6144ea)] text-white"
                        }`}
                        aria-hidden="true"
                      >
                        {row.submissionStatus === "NEEDS_REVISION" ? (
                          <Clock className="size-4" />
                        ) : (
                          <ClipboardList className="size-4" />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        {/* آپدیت ۱۵: wrap شدن عنوان به‌جای nowrap — منبع اصلی سرریز افقی موبایل */}
                        <span className="line-clamp-2 break-words text-[13px] font-bold leading-snug text-foreground">
                          {row.title}
                        </span>
                        <span className="mt-0.5 block break-words text-[11px] leading-snug text-muted-foreground">
                          {row.course} · {countdownLabel(row.dueAt)}
                        </span>
                      </span>
                      {row.submissionStatus === "NEEDS_REVISION" ? (
                        <span className="shrink-0 rounded-full bg-destructive/10 px-2 py-0.5 text-[10px] font-bold text-destructive">
                          نیازمند اصلاح
                        </span>
                      ) : null}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        {/* حضور و غیاب */}
        <Card className="flex min-w-0 flex-col">
          <CardHeader className="flex-row items-center justify-between gap-2 pb-3">
            <CardTitle className="flex items-center gap-2 text-sm">
              <span className="icon-tile size-8 bg-[linear-gradient(140deg,#43dfa2,#0f9d63)] text-white">
                <CalendarCheck className="size-4" />
              </span>
              حضور و غیاب من
            </CardTitle>
            <Button asChild variant="ghost" size="sm">
              <Link href="/dashboard/attendance">
                جزئیات
                <ChevronLeft />
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="flex-1">
            <ul className="grid grid-cols-5 gap-2 text-center">
              {[
                { label: "حاضر", value: attendance.PRESENT, icon: CheckCircle2, tone: "text-success" },
                { label: "غایب", value: attendance.ABSENT, icon: XCircle, tone: "text-destructive" },
                { label: "تأخیر", value: attendance.LATE, icon: Clock, tone: "text-achievement" },
                { label: "موجه", value: attendance.EXCUSED, icon: ShieldCheck, tone: "text-info" },
                {
                  label: "ثبت‌نشده",
                  value: attendance.UNRECORDED,
                  icon: FileQuestion,
                  tone: "text-muted-foreground",
                },
              ].map((item) => (
                <li key={item.label} className="neu-inset rounded-xl px-1 py-3">
                  <item.icon className={`mx-auto size-4 ${item.tone}`} aria-hidden="true" />
                  <p className="mt-1 text-lg font-extrabold tabular-nums text-foreground">
                    {faNumber(item.value)}
                  </p>
                  <p className="text-[10px] font-semibold text-muted-foreground">{item.label}</p>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
              وضعیت‌ها فقط برای اطلاع شماست؛ درصد یا امتیازی برای حضور محاسبه نمی‌شود.
            </p>
          </CardContent>
        </Card>
      </div>

      {/* گیمیفیکیشن */}
      <section className="grid gap-5 lg:grid-cols-[1.15fr_1fr]">
        <Card className="relative min-w-0 overflow-hidden">
          <div
            className="absolute -end-10 -top-10 size-40 rounded-full bg-brand-gradient-soft blur-2xl"
            aria-hidden="true"
          />
          <CardHeader className="relative flex-row items-center gap-2 pb-3">
            <CardTitle className="flex items-center gap-2 text-sm">
              <span className="icon-tile size-8 bg-[linear-gradient(140deg,#ffcf68,#e39a1c)] text-white">
                <Trophy className="size-4" />
              </span>
              پیشرفت و رتبه
            </CardTitle>
          </CardHeader>
          <CardContent className="relative space-y-4">
            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-xl bg-surface-inset px-3 py-3 text-center">
                <Target className="mx-auto size-4 text-primary" aria-hidden="true" />
                <p className="mt-1 text-xl font-extrabold tabular-nums text-foreground">
                  {faNumber(overview.totalScore)}
                </p>
                <p className="text-[10px] font-semibold text-muted-foreground">امتیاز کل</p>
              </div>
              <div className="rounded-xl bg-surface-inset px-3 py-3 text-center">
                <Trophy className="mx-auto size-4 text-achievement" aria-hidden="true" />
                <p className="mt-1 text-xl font-extrabold tabular-nums text-foreground">
                  {overview.monthlyRank ? faNumber(overview.monthlyRank) : "—"}
                </p>
                <p className="text-[10px] font-semibold text-muted-foreground">رتبه ماه</p>
              </div>
              <div className="rounded-xl bg-surface-inset px-3 py-3 text-center">
                <Flame className="mx-auto size-4 text-destructive" aria-hidden="true" />
                <p className="mt-1 text-xl font-extrabold tabular-nums text-foreground">
                  {faNumber(overview.successCount)}
                </p>
                <p className="text-[10px] font-semibold text-muted-foreground">تکلیف موفق</p>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-semibold">
                <span className="text-muted-foreground">
                  {overview.nextRankTitle
                    ? `تا مقام ${overview.nextRankTitle}`
                    : "در بالاترین مقام هستی"}
                </span>
                <span className="text-primary">
                  {overview.nextRankTitle
                    ? `${faNumber(overview.remainingToNext)} امتیاز`
                    : "🏆"}
                </span>
              </div>
              <div className="neu-inset h-2.5 overflow-hidden rounded-full">
                <div
                  className="h-full rounded-full bg-brand-gradient transition-[width] duration-500 ease-[var(--ease-out)]"
                  style={{ width: `${Math.max(4, Math.round(overview.progressPercent))}%` }}
                />
              </div>
            </div>

            <Button asChild variant="outline" size="sm">
              <Link href="/dashboard/progress">
                مشاهده کارنامه و جدول برترین‌ها
                <ArrowLeft />
              </Link>
            </Button>
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardHeader className="flex-row items-center justify-between gap-2 pb-3">
            <CardTitle className="flex items-center gap-2 text-sm">
              <span className="icon-tile size-8 bg-[linear-gradient(140deg,#a99aff,#7657f6)] text-white">
                <Award className="size-4" />
              </span>
              کلکسیون نشان‌ها
            </CardTitle>
            <Button asChild variant="ghost" size="sm">
              <Link href="/dashboard/badges">
                همه
                <ChevronLeft />
              </Link>
            </Button>
          </CardHeader>
          <CardContent>
            {nextBadge.length === 0 ? (
              <p className="rounded-xl bg-surface-inset px-4 py-6 text-center text-xs font-medium text-muted-foreground">
                اولین نشان تو با تحویل یک تکلیف موفق روشن می‌شود.
              </p>
            ) : (
              <ul className="grid grid-cols-3 gap-2.5">
                {nextBadge.map((badge, index) => (
                  <li
                    key={badge.id}
                    style={{ "--i": index } as React.CSSProperties}
                    className="pop neu-raised flex flex-col items-center gap-1.5 rounded-xl px-2 py-3 text-center"
                  >
                    <span
                      className="icon-tile size-10 rounded-full bg-[linear-gradient(140deg,#ffcf68,#e39a1c)] text-white"
                      aria-hidden="true"
                    >
                      <BadgeIcon
                        badgeId={badge.badgeId}
                        iconKey={badge.iconKey}
                        iconName={badge.iconName}
                        kind={badge.kind}
                        className="size-5"
                      />
                    </span>
                    <span className="line-clamp-2 text-[11px] font-bold leading-tight text-foreground">
                      {badge.title}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </section>

      {/* اعلان‌ها و پشتیبانی */}
      <section className="grid gap-5 lg:grid-cols-[1.2fr_0.8fr]">
        <Card className="min-w-0">
          <CardHeader className="flex-row items-center justify-between gap-2 pb-3">
            <CardTitle className="flex items-center gap-2 text-sm">
              <span className="icon-tile size-8 bg-[linear-gradient(140deg,#ff8fa2,#e0405c)] text-white">
                <Bell className="size-4" />
              </span>
              آخرین اعلان‌ها
            </CardTitle>
            <Button asChild variant="ghost" size="sm">
              <Link href="/dashboard/notifications">
                همه
                <ChevronLeft />
              </Link>
            </Button>
          </CardHeader>
          <CardContent>
            {notifications.length === 0 ? (
              <p className="rounded-xl bg-surface-inset px-4 py-6 text-center text-xs font-medium text-muted-foreground">
                هنوز اعلانی دریافت نکرده‌ای.
              </p>
            ) : (
              <ul className="space-y-2">
                {notifications.map((item) => {
                  const body = (
                    <div className="flex items-start gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-secondary/60">
                      <span
                        className={`mt-1.5 size-2 shrink-0 rounded-full ${
                          item.isRead ? "bg-border-strong" : "bg-primary"
                        }`}
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-2 break-words text-[12.5px] font-bold leading-snug text-foreground">
                          {item.title}
                        </p>
                        {item.body ? (
                          <p className="mt-0.5 line-clamp-1 text-[11px] text-muted-foreground">
                            {item.body}
                          </p>
                        ) : null}
                        <p className="mt-1 text-[10px] text-muted-foreground/80">
                          {formatJalaliDateTime(item.createdAt)}
                        </p>
                      </div>
                    </div>
                  );
                  return (
                    <li key={item.id}>
                      {item.href ? <Link href={item.href}>{body}</Link> : body}
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card className="flex min-w-0 flex-col justify-between gap-4 p-5">
          <div className="flex items-start gap-3">
            <span className="icon-tile size-11 bg-[linear-gradient(140deg,#5fe0f0,#1aa7bd)] text-white">
              <LifeBuoy className="size-5" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-bold text-foreground">نیاز به کمک داری؟</p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                {openTickets > 0
                  ? `${faNumber(openTickets)} پیام بی‌پاسخ داری؛ مدرس به‌زودی پاسخ می‌دهد.`
                  : "سؤالت را به‌صورت پیام بفرست؛ مدرس دوره پاسخ می‌دهد."}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="gradient" size="sm">
              <Link href="/dashboard/tickets">
                <LifeBuoy />
                پیام‌های من
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href="/dashboard/progress">
                <TrendingUp />
                پیشرفت
              </Link>
            </Button>
          </div>
        </Card>
      </section>
    </div>
  );
}
