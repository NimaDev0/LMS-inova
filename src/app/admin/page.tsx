import Link from "next/link";
import {
  Users,
  UserRoundCheck,
  BookOpen,
  Layers,
  LifeBuoy,
  ArrowLeft,
  Inbox,
  Ticket as TicketIcon,
  ChartLine,
  Sparkles,
  CalendarCheck,
  ClipboardList,
} from "lucide-react";
import { db } from "@/lib/db";
import { StatCard } from "@/components/shared/stat-card";
import { EmptyState } from "@/components/shared/empty-state";
import { TicketStatusBadge } from "@/components/tickets/status-badge";
import { AdminAnalytics } from "@/components/analytics/admin-analytics";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { faNumber, formatJalaliDateTime, excerpt } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "داشبورد مدیریت" };

export default async function AdminDashboardPage() {
  const [
    studentsCount,
    teachersCount,
    coursesCount,
    sessionsCount,
    openTickets,
    activeSessions,
    latestTickets,
  ] = await Promise.all([
    db.user.count({ where: { role: "STUDENT" } }),
    db.user.count({ where: { role: "TEACHER" } }),
    db.course.count(),
    db.session.count(),
    db.ticket.count({ where: { status: "OPEN" } }),
    db.attendanceSession.count({ where: { status: "ACTIVE" } }),
    db.ticket.findMany({
      orderBy: { updatedAt: "desc" },
      take: 6,
      include: {
        student: { select: { fullName: true } },
        course: { select: { title: true } },
        teacher: { select: { fullName: true } },
        messages: { orderBy: { createdAt: "desc" }, take: 1, select: { messageBody: true } },
      },
    }),
  ]);

  return (
    <div className="space-y-7">
      {/* خوشامدگویی */}
      <section className="rise neu-raised-lg relative overflow-hidden rounded-3xl bg-brand-gradient p-6 text-white sm:p-8">
        <div className="absolute inset-0 bg-dots opacity-70" aria-hidden="true" />
        <div
          className="absolute -bottom-24 -start-10 size-64 rounded-full bg-white/15 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="absolute -top-16 end-16 size-48 rounded-full bg-[#a99aff]/40 blur-3xl"
          aria-hidden="true"
        />

        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-white/85">
              <Sparkles className="size-3.5" aria-hidden="true" />
              مرکز کنترل اینوا
            </p>
            <h1 className="text-2xl font-extrabold sm:text-3xl">داشبورد مدیریت</h1>
            <p className="max-w-xl text-sm leading-relaxed text-white/85">
              {faNumber(studentsCount)} هنرجو، {faNumber(teachersCount)} مدرس و{" "}
              {faNumber(coursesCount)} دوره فعال؛ نمای کلی سامانه در یک نگاه.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Link
              href="/admin/analytics"
              className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-xs font-bold text-[#4a34c4] transition-transform duration-150 hover:bg-white/90 active:scale-[0.97]"
            >
              <ChartLine className="size-4" aria-hidden="true" />
              تحلیل و آمار
            </Link>
            <Link
              href="/admin/students"
              className="inline-flex items-center gap-2 rounded-xl bg-white/15 px-4 py-2 text-xs font-bold text-white backdrop-blur transition-colors hover:bg-white/25"
            >
              <Users className="size-4" aria-hidden="true" />
              هنرجویان
            </Link>
            <Link
              href="/admin/courses"
              className="inline-flex items-center gap-2 rounded-xl bg-white/15 px-4 py-2 text-xs font-bold text-white backdrop-blur transition-colors hover:bg-white/25"
            >
              <BookOpen className="size-4" aria-hidden="true" />
              دوره‌ها
            </Link>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
        <StatCard icon={Users} value={faNumber(studentsCount)} label="هنرجو" tone="violet" index={0} />
        <StatCard icon={UserRoundCheck} value={faNumber(teachersCount)} label="مدرس" tone="blue" index={1} />
        <StatCard icon={BookOpen} value={faNumber(coursesCount)} label="دوره آموزشی" tone="emerald" index={2} />
        <StatCard icon={Layers} value={faNumber(sessionsCount)} label="جلسه" tone="cyan" index={3} />
        <StatCard icon={LifeBuoy} value={faNumber(openTickets)} label="پیام بی‌پاسخ" tone="rose" index={4} />
        <StatCard
          icon={CalendarCheck}
          value={faNumber(activeSessions)}
          label="جلسه در حال برگزاری"
          tone="amber"
          index={5}
        />
      </section>

      {/* تکالیف و میان‌برها */}
      <section className="grid gap-4 md:grid-cols-3">
        <Card interactive className="flex items-start gap-3 p-5">
          <span
            className="icon-tile size-11 shrink-0 bg-[linear-gradient(140deg,#8f74ff,#4d8dff)] text-white"
            aria-hidden="true"
          >
            <ClipboardList className="size-5" />
          </span>
          <div>
            <p className="text-sm font-bold text-foreground">تکالیف و ارزیابی</p>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              ساخت تکلیف، بررسی پاسخ‌ها و ارزیابی نهایی هنرجویان.
            </p>
            <Button asChild variant="gradient" size="sm" className="mt-3">
              <Link href="/admin/assignments">مدیریت تکالیف</Link>
            </Button>
          </div>
        </Card>

        <Card interactive className="flex items-start gap-3 p-5">
          <span
            className="icon-tile size-11 shrink-0 bg-[linear-gradient(140deg,#ffcf68,#e39a1c)] text-white"
            aria-hidden="true"
          >
            <Sparkles className="size-5" />
          </span>
          <div>
            <p className="text-sm font-bold text-foreground">گیمیفیکیشن</p>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              مقام‌ها، نشان‌ها، آستانه امتیاز و بازسازی امتیازها.
            </p>
            <Button asChild variant="outline" size="sm" className="mt-3">
              <Link href="/admin/gamification">تنظیمات گیمیفیکیشن</Link>
            </Button>
          </div>
        </Card>

        <Card interactive className="flex items-start gap-3 p-5">
          <span
            className="icon-tile size-11 shrink-0 bg-[linear-gradient(140deg,#43dfa2,#0f9d63)] text-white"
            aria-hidden="true"
          >
            <TicketIcon className="size-5" />
          </span>
          <div>
            <p className="text-sm font-bold text-foreground">پاسخ به پیام‌ها</p>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              {openTickets > 0
                ? `${faNumber(openTickets)} پیام بی‌پاسخ در سامانه است.`
                : "در حال حاضر پیام بی‌پاسخی ندارید."}
            </p>
            <Button asChild variant="outline" size="sm" className="mt-3">
              <Link href="/admin/tickets">
                <TicketIcon />
                صندوق پیام‌ها
              </Link>
            </Button>
          </div>
        </Card>
      </section>

      {/* تحلیل‌ها */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold text-foreground">
              <ChartLine className="size-4 text-primary" aria-hidden="true" />
              تحلیل روند سامانه
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              داده‌های واقعی ثبت‌نام، تکالیف، حضور و فعالیت
            </p>
          </div>
          <Button asChild variant="ghost" size="sm">
            <Link href="/admin/analytics">
              صفحه تحلیل کامل
              <ArrowLeft />
            </Link>
          </Button>
        </div>
        <AdminAnalytics />
      </section>

      {/* پیام‌های اخیر */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-foreground">آخرین پیام‌های پشتیبانی</h2>
          <Button asChild variant="ghost" size="sm">
            <Link href="/admin/tickets">
              مشاهده همه
              <ArrowLeft />
            </Link>
          </Button>
        </div>

        {latestTickets.length === 0 ? (
          <EmptyState
            icon={Inbox}
            title="هنوز پیامی ثبت نشده است"
            description="پیام‌های پشتیبانی هنرجویان این‌جا نمایش داده می‌شوند."
          />
        ) : (
          <div className="grid grid-cols-1 gap-3">
            {latestTickets.map((ticket, index) => (
              <Link
                key={ticket.id}
                href={`/admin/tickets/${ticket.id}`}
                style={{ "--i": index } as React.CSSProperties}
                className="rise group flex min-w-0 items-center gap-4 rounded-2xl border border-border/70 bg-card p-4 transition-[transform,border-color,box-shadow] duration-200 ease-[var(--ease-out)] hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-soft"
              >
                <span
                  className="icon-tile size-11 shrink-0 bg-[linear-gradient(140deg,#a99aff,#7657f6)] font-bold text-white"
                  aria-hidden="true"
                >
                  {ticket.student.fullName.trim().charAt(0) || "؟"}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-foreground">
                      {ticket.student.fullName}
                    </span>
                    <TicketStatusBadge status={ticket.status} />
                    {ticket.course ? (
                      <span className="rounded-full bg-surface-inset px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
                        {ticket.course.title}
                      </span>
                    ) : null}
                    {ticket.teacher ? (
                      <span className="rounded-full bg-info/10 px-2 py-0.5 text-[11px] font-semibold text-info">
                        {ticket.teacher.fullName}
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1 truncate text-sm font-semibold text-foreground/90">
                    {ticket.subject}
                  </p>
                  {ticket.messages[0] ? (
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">
                      {excerpt(ticket.messages[0].messageBody, 90)}
                    </p>
                  ) : null}
                </div>
                <div className="hidden shrink-0 text-left text-xs text-muted-foreground sm:block">
                  {formatJalaliDateTime(ticket.updatedAt)}
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
