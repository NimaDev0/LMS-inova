import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, BookOpen, GraduationCap } from "lucide-react";
import { db } from "@/lib/db";
import { requireTeacher } from "@/lib/guards";
import { ticketAccessForAsync } from "@/lib/access";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { TicketStatusBadge } from "@/components/tickets/status-badge";
import { TicketConversation, type TicketMessageView } from "@/components/tickets/conversation";
import { TicketReplyForm } from "@/components/tickets/reply-form";
import { TicketStatusControls } from "@/components/tickets/status-controls";
import { MAX_TICKET_ATTACHMENTS, getTicketMaxUploadMb } from "@/lib/validation";
import { formatJalaliDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "پیام پشتیبانی" };

export default async function TeacherTicketDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const teacher = await requireTeacher();
  const { id } = await params;
  const ticketId = Number(id);
  if (!Number.isInteger(ticketId) || ticketId <= 0) notFound();

  const ticket = await db.ticket.findUnique({
    where: { id: ticketId },
    include: {
      student: { select: { fullName: true, username: true, isActive: true } },
      course: { select: { title: true } },
      messages: {
        orderBy: { createdAt: "asc" },
        include: { attachments: true },
      },
    },
  });

  // کنترل دسترسی: فقط تیکت‌های اختصاص‌یافته به این مدرس (غیرمجاز → 404)
  if (!ticket) notFound();
  const access = await ticketAccessForAsync(teacher, {
    studentId: ticket.studentId,
    teacherId: ticket.teacherId,
    courseId: ticket.courseId,
  });
  if (!access.canView) notFound();

  await db.notification.updateMany({
    where: { userId: teacher.id, isRead: false, dedupeKey: { startsWith: `notif:ticket:${ticketId}:` } },
    data: { isRead: true, readAt: new Date() },
  });

  const messages: TicketMessageView[] = ticket.messages.map((m) => ({
    id: m.id,
    senderName: m.senderName,
    senderRole: m.senderRole,
    messageBody: m.messageBody,
    createdAt: m.createdAt.toISOString(),
    attachments: m.attachments.map((a) => ({
      id: a.id,
      originalName: a.originalName,
      mimeType: a.mimeType,
      fileSize: a.fileSize,
      createdAt: a.createdAt.toISOString(),
    })),
  }));

  return (
    <div className="teacher-page teacher-support mx-auto max-w-3xl">
      <nav className="panel-crumbs" aria-label="مسیر صفحه">
        <Link href="/teacher/tickets">پیام‌ها و پشتیبانی</Link>
        <span aria-current="page">
          <ChevronLeft aria-hidden="true" />
          {ticket.subject}
        </span>
      </nav>

      <div className="teacher-heading teacher-row">
        <div className="space-y-1">
          <h1 className="text-xl font-extrabold text-foreground">{ticket.subject}</h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span>ایجاد: {formatJalaliDateTime(ticket.createdAt)}</span>
            <TicketStatusBadge status={ticket.status} />
            {ticket.closedAt ? (
              <span>بسته‌شده در {formatJalaliDateTime(ticket.closedAt)}</span>
            ) : null}
          </div>
        </div>
        <TicketStatusControls ticketId={ticket.id} status={ticket.status} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-sm text-muted-foreground">
              <GraduationCap className="size-4 text-primary" />
              هنرجو
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1 text-sm">
            <p className="font-bold text-foreground">
              {ticket.student.fullName}
              {!ticket.student.isActive ? (
                <span className="ms-2 text-[11px] font-bold text-warning">(حساب غیرفعال)</span>
              ) : null}
            </p>
            <p dir="ltr" className="text-start font-mono text-xs text-muted-foreground">
              {ticket.student.username}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-sm text-muted-foreground">
              <BookOpen className="size-4 text-blue-500" />
              دوره مرتبط
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm">
            {ticket.course ? (
              <p className="font-semibold text-secondary-foreground">{ticket.course.title}</p>
            ) : (
              <p className="text-muted-foreground">دوره حذف شده است</p>
            )}
          </CardContent>
        </Card>
      </div>

      <section className="space-y-4">
        <h2 className="text-base font-bold text-foreground">پیام‌ها</h2>
        <TicketConversation messages={messages} />
      </section>

      <Card className="border-primary/20 bg-accent/70">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm text-primary">پاسخ به هنرجو</CardTitle>
        </CardHeader>
        <CardContent>
          <TicketReplyForm
            ticketId={ticket.id}
            maxFiles={MAX_TICKET_ATTACHMENTS}
            maxMb={getTicketMaxUploadMb()}
            placeholder="پاسخ خود را به هنرجو بنویسید…"
            submitLabel="ارسال پاسخ"
          />
        </CardContent>
      </Card>
    </div>
  );
}
