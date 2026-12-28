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
import { Card } from "@/components/ui/card";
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
    <div className="admin-page admin-overview">
      {/* خوشامدگویی */}
      <section className="admin-hero rise">
        <div className="admin-hero-inner">
          <div className="space-y-2">
            <p className="flex items-center gap-2 text-xs font-semibold text-white/95">
              <Sparkles className="size-3.5" aria-hidden="true" />
              مرکز کنترل اینوا
            </p>
            <h1 className="text-2xl font-black sm:text-3xl">داشبورد مدیریت</h1>
            <p className="max-w-xl text-sm leading-relaxed text-white/95">
              {faNumber(studentsCount)} هنرجو، {faNumber(teachersCount)} مدرس و{" "}
              {faNumber(coursesCount)} دوره فعال؛ نمای کلی سامانه در یک نگاه.
            </p>
          </div>

          <div className="admin-hero-actions">
            <Link href="/admin/analytics">
              <ChartLine className="size-4" aria-hidden="true" />
              تحلیل و آمار
            </Link>
            <Link href="/admin/students">
              <Users className="size-4" aria-hidden="true" />
              هنرجویان
            </Link>
            <Link href="/admin/courses">
              <BookOpen className="size-4" aria-hidden="true" />
              دوره‌ها
            </Link>
          </div>
        </div>
      </section>

      <section className="admin-totals">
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
      <section className="admin-shortcuts">
        <Card interactive className="admin-shortcut">
          <span className="admin-glyph text-primary" aria-hidden="true">
            <ClipboardList className="size-5" />
          </span>
          <div>
            <p className="text-sm font-bold text-foreground">تکالیف و ارزیابی</p>
            <p className="admin-shortcut-description">
              ساخت تکلیف، بررسی پاسخ‌ها و ارزیابی نهایی هنرجویان.
            </p>
            <Button asChild variant="gradient" size="sm" className="self-start">
              <Link href="/admin/assignments">مدیریت تکالیف</Link>
            </Button>
          </div>
        </Card>

        <Card interactive className="admin-shortcut">
          <span className="admin-glyph text-achievement" aria-hidden="true">
            <Sparkles className="size-5" />
          </span>
          <div>
            <p className="text-sm font-bold text-foreground">گیمیفیکیشن</p>
            <p className="admin-shortcut-description">
              مقام‌ها، نشان‌ها، آستانه امتیاز و بازسازی امتیازها.
            </p>
            <Button asChild variant="outline" size="sm" className="self-start">
              <Link href="/admin/gamification">تنظیمات گیمیفیکیشن</Link>
            </Button>
          </div>
        </Card>

        <Card interactive className="admin-shortcut">
          <span className="admin-glyph text-success" aria-hidden="true">
            <TicketIcon className="size-5" />
          </span>
          <div>
            <p className="text-sm font-bold text-foreground">پاسخ به پیام‌ها</p>
            <p className="admin-shortcut-description">
              {openTickets > 0
                ? `${faNumber(openTickets)} پیام بی‌پاسخ در سامانه است.`
                : "در حال حاضر پیام بی‌پاسخی ندارید."}
            </p>
            <Button asChild variant="outline" size="sm" className="self-start">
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
        <div className="admin-section-heading">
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
        <div className="admin-section-heading">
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
          <div className="admin-latest">
            {latestTickets.map((ticket, index) => (
              <Link
                key={ticket.id}
                href={`/admin/tickets/${ticket.id}`}
                style={{ "--i": index } as React.CSSProperties}
                className="rise admin-ticket"
              >
                <span
                  className="admin-avatar"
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
