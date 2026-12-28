import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, BookOpen, UserRound } from "lucide-react";
import { db } from "@/lib/db";
import { requireStudent } from "@/lib/guards";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { TicketStatusBadge } from "@/components/tickets/status-badge";
import { TicketConversation, type TicketMessageView } from "@/components/tickets/conversation";
import { TicketReplyForm } from "@/components/tickets/reply-form";
import {
  MANAGEMENT_RECIPIENT_LABEL,
  MAX_TICKET_ATTACHMENTS,
  getTicketMaxUploadMb,
} from "@/lib/validation";
import { formatJalaliDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "پیام پشتیبانی" };

export default async function StudentTicketDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const student = await requireStudent();
  const { id } = await params;
  const ticketId = Number(id);
  if (!Number.isInteger(ticketId) || ticketId <= 0) notFound();

  // کنترل دسترسی: فقط تیکت‌های خودِ این هنرجو (غیرمجاز → 404)
  const ticket = await db.ticket.findFirst({
    where: { id: ticketId, studentId: student.id },
    include: {
      course: { select: { title: true } },
      teacher: { select: { fullName: true, role: true } },
      messages: {
        orderBy: { createdAt: "asc" },
        include: { attachments: true },
      },
    },
  });
  if (!ticket) notFound();

  await db.notification.updateMany({
    where: { userId: student.id, isRead: false, dedupeKey: { startsWith: `notif:ticket:${ticketId}:` } },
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
    <div className="student-page student-thread">
      <nav className="panel-crumbs" aria-label="مسیر صفحه">
        <Link href="/dashboard/tickets">پیام‌ها و پشتیبانی</Link>
        <span aria-current="page">
          <ChevronLeft aria-hidden="true" />
          {ticket.subject}
        </span>
      </nav>

      <div className="student-heading">
        <h1>{ticket.subject}</h1>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span>ایجاد: {formatJalaliDateTime(ticket.createdAt)}</span>
          <TicketStatusBadge status={ticket.status} />
          {ticket.closedAt ? <span>بسته‌شده در {formatJalaliDateTime(ticket.closedAt)}</span> : null}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-sm text-muted-foreground">
              <UserRound className="size-4 text-info" />
              {ticket.teacher?.role === "ADMIN" ? MANAGEMENT_RECIPIENT_LABEL : "مدرس"}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm">
            {ticket.teacher ? (
              <p className="font-bold text-foreground">
                {ticket.teacher.role === "ADMIN"
                  ? MANAGEMENT_RECIPIENT_LABEL
                  : ticket.teacher.fullName}
              </p>
            ) : (
              <p className="text-muted-foreground">مدرس حذف شده است؛ پاسخ‌ها توسط مدیریت پیگیری می‌شود.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-sm text-muted-foreground">
              <BookOpen className="size-4 text-primary" />
              دوره مرتبط
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm">
            {ticket.course ? (
              <p className="font-semibold text-secondary-foreground">{ticket.course.title}</p>
            ) : ticket.teacher?.role === "ADMIN" ? (
              <p className="text-muted-foreground">بدون دوره مرتبط (پیام به مدیریت سامانه)</p>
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

      <Card className="border-primary/20 bg-accent/40">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm text-primary">پیام جدید</CardTitle>
        </CardHeader>
        <CardContent>
          <TicketReplyForm
            ticketId={ticket.id}
            maxFiles={MAX_TICKET_ATTACHMENTS}
            maxMb={getTicketMaxUploadMb()}
            placeholder="پیام یا پرسش جدید خود را بنویسید…"
            submitLabel="ارسال پیام"
          />
        </CardContent>
      </Card>
    </div>
  );
}
