import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, IdCard, ImagePlus, ShieldCheck } from "lucide-react";
import { db } from "@/lib/db";
import { requireAuth, roleHome } from "@/lib/guards";
import { avatarSrc } from "@/lib/avatar";
import { ROLE_LABELS } from "@/lib/validation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ActiveBadge } from "@/components/shared/status-badges";
import { AvatarManager } from "@/components/account/avatar-manager";
import {
  SupportMessagesSection,
  type SupportTicketItem,
} from "@/components/account/support-messages";
import {
  MAX_TICKET_ATTACHMENTS,
  getTicketMaxUploadMb,
} from "@/lib/validation";
import { formatJalaliDate } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "اطلاعات شخصی" };

/** صفحه اطلاعات شخصی مشترک برای هر سه نقش — تصویر پروفایل و مشخصات حساب */
export default async function AccountPage() {
  const current = await requireAuth();

  // فقط داده‌های خودِ کاربر؛ هیچ شناسه‌ای از ورودی پذیرفته نمی‌شود
  const user = await db.user.findUnique({
    where: { id: current.id },
    select: {
      id: true,
      fullName: true,
      username: true,
      role: true,
      isActive: true,
      createdAt: true,
      avatarKey: true,
      _count: { select: { enrollments: true, teacherCourses: true } },
    },
  });
  if (!user) return null;

  const url = avatarSrc(user.id, user.avatarKey);
  const coursesCount = user.role === "TEACHER" ? user._count.teacherCourses : user._count.enrollments;

  // ---------- پیام و پشتیبانی: استفاده از سیستم تیکت فعلی (بدون سیستم موازی) ----------
  const ticketWhere =
    user.role === "STUDENT"
      ? { studentId: user.id }
      : user.role === "TEACHER"
        ? { teacherId: user.id }
        : { OR: [{ status: "OPEN" }, { messages: { some: { senderId: user.id } } }] };

  const tickets = await db.ticket.findMany({
    where: ticketWhere,
    orderBy: { updatedAt: "desc" },
    take: 20,
    include: {
      course: { select: { title: true } },
      student: { select: { fullName: true } },
      teacher: { select: { fullName: true } },
      messages: {
        orderBy: { createdAt: "asc" },
        take: 50,
        include: { attachments: { orderBy: { id: "asc" } } },
      },
    },
  });

  const ticketBasePath =
    user.role === "ADMIN"
      ? "/admin/tickets"
      : user.role === "TEACHER"
        ? "/teacher/tickets"
        : "/dashboard/tickets";

  const supportTickets: SupportTicketItem[] = tickets.map((ticket) => ({
    id: ticket.id,
    subject: ticket.subject,
    status: ticket.status,
    updatedAt: ticket.updatedAt.toISOString(),
    courseTitle: ticket.course?.title ?? null,
    counterpartName:
      user.role === "STUDENT"
        ? ticket.teacher?.fullName ?? "مدیریت سامانه"
        : ticket.student.fullName,
    counterpartLabel: user.role === "STUDENT" ? "مدرس" : "هنرجو",
    href: `${ticketBasePath}/${ticket.id}`,
    canReply: ticket.status !== "CLOSED",
    replyHint: "این مکالمه بسته شده است؛ برای ادامه، از بخش پیام‌ها گفت‌وگوی جدیدی آغاز کنید.",
    messages: ticket.messages.map((message) => ({
      id: message.id,
      senderName: message.senderName,
      senderRole: message.senderRole,
      messageBody: message.messageBody,
      createdAt: message.createdAt.toISOString(),
      attachments: message.attachments.map((attachment) => ({
        id: attachment.id,
        originalName: attachment.originalName,
        mimeType: attachment.mimeType,
        fileSize: attachment.fileSize,
        createdAt: attachment.createdAt.toISOString(),
      })),
    })),
  }));

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header className="space-y-1">
        <h1 className="flex items-center gap-2 text-2xl font-extrabold text-foreground">
          <IdCard className="size-6 text-primary" aria-hidden="true" />
          اطلاعات شخصی
        </h1>
        <p className="text-sm text-muted-foreground">
          تصویر پروفایل و مشخصات حساب کاربری خود را در این‌جا می‌بینید.
        </p>
      </header>

      <Card>
        <CardHeader className="flex-row items-center gap-2">
          <span className="icon-tile size-9 bg-[linear-gradient(140deg,#a99aff,#7657f6)] text-white">
            <ImagePlus className="size-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <CardTitle className="text-sm">تصویر پروفایل</CardTitle>
            <CardDescription>
              تصویر دلخواه خود را بارگذاری کنید؛ در هدر داشبورد و منوی پروفایل نمایش داده می‌شود.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <AvatarManager userId={user.id} fullName={user.fullName} avatarUrl={url} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">مشخصات حساب</CardTitle>
          <CardDescription>
            نام کاربری و نقش حساب فقط توسط مدیریت سامانه قابل تغییر است.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl bg-surface-inset px-3 py-2.5">
              <dt className="text-[11px] font-semibold text-muted-foreground">نام و نام خانوادگی</dt>
              <dd className="mt-1 break-words text-sm font-bold text-foreground">{user.fullName}</dd>
            </div>
            <div className="rounded-xl bg-surface-inset px-3 py-2.5">
              <dt className="text-[11px] font-semibold text-muted-foreground">نام کاربری</dt>
              <dd dir="ltr" className="mt-1 text-start font-mono text-sm font-semibold text-foreground">
                {user.username}
              </dd>
            </div>
            <div className="rounded-xl bg-surface-inset px-3 py-2.5">
              <dt className="text-[11px] font-semibold text-muted-foreground">نقش</dt>
              <dd className="mt-1">
                <Badge>{ROLE_LABELS[user.role] ?? user.role}</Badge>
              </dd>
            </div>
            <div className="rounded-xl bg-surface-inset px-3 py-2.5">
              <dt className="text-[11px] font-semibold text-muted-foreground">وضعیت حساب</dt>
              <dd className="mt-1">
                <ActiveBadge isActive={user.isActive} />
              </dd>
            </div>
            <div className="rounded-xl bg-surface-inset px-3 py-2.5">
              <dt className="text-[11px] font-semibold text-muted-foreground">تاریخ عضویت</dt>
              <dd className="mt-1 text-sm font-semibold text-foreground">
                {formatJalaliDate(user.createdAt)}
              </dd>
            </div>
            <div className="rounded-xl bg-surface-inset px-3 py-2.5">
              <dt className="text-[11px] font-semibold text-muted-foreground">
                {user.role === "TEACHER" ? "دوره‌های تخصیص‌یافته" : "دوره‌های من"}
              </dt>
              <dd className="mt-1 text-sm font-semibold text-foreground">{coursesCount}</dd>
            </div>
          </dl>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href={roleHome(user.role)}>
                <ArrowLeft />
                بازگشت به داشبورد
              </Link>
            </Button>
            {user.role === "TEACHER" ? (
              <Button asChild variant="ghost" size="sm">
                <Link href="/teacher/account">
                  <ShieldCheck />
                  تغییر رمز عبور
                </Link>
              </Button>
            ) : null}
          </div>
        </CardContent>
      </Card>

      <SupportMessagesSection
        tickets={supportTickets}
        role={user.role}
        maxFiles={MAX_TICKET_ATTACHMENTS}
        maxMb={getTicketMaxUploadMb()}
        startHref={ticketBasePath}
      />
    </div>
  );
}
