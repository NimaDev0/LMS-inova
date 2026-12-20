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
    <div className="mx-auto max-w-3xl space-y-5">
      <nav className="flex items-center gap-1.5 text-sm font-medium text-slate-400">
        <Link href="/dashboard/tickets" className="transition-colors hover:text-violet-600">
          پیام‌ها و پشتیبانی
        </Link>
        <ChevronLeft className="size-4" />
        <span className="truncate text-slate-700">{ticket.subject}</span>
      </nav>

      <div className="space-y-1">
        <h1 className="text-xl font-extrabold text-slate-900">{ticket.subject}</h1>
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
          <span>ایجاد: {formatJalaliDateTime(ticket.createdAt)}</span>
          <TicketStatusBadge status={ticket.status} />
          {ticket.closedAt ? <span>بسته‌شده در {formatJalaliDateTime(ticket.closedAt)}</span> : null}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-sm text-slate-500">
              <UserRound className="size-4 text-blue-500" />
              {ticket.teacher?.role === "ADMIN" ? MANAGEMENT_RECIPIENT_LABEL : "مدرس"}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm">
            {ticket.teacher ? (
              <p className="font-bold text-slate-800">
                {ticket.teacher.role === "ADMIN"
                  ? MANAGEMENT_RECIPIENT_LABEL
                  : ticket.teacher.fullName}
              </p>
            ) : (
              <p className="text-slate-400">مدرس حذف شده است؛ پاسخ‌ها توسط مدیریت پیگیری می‌شود.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-sm text-slate-500">
              <BookOpen className="size-4 text-violet-500" />
              دوره مرتبط
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm">
            {ticket.course ? (
              <p className="font-semibold text-slate-700">{ticket.course.title}</p>
            ) : ticket.teacher?.role === "ADMIN" ? (
              <p className="text-slate-400">بدون دوره مرتبط (پیام به مدیریت سامانه)</p>
            ) : (
              <p className="text-slate-400">دوره حذف شده است</p>
            )}
          </CardContent>
        </Card>
      </div>

      <section className="space-y-4">
        <h2 className="text-base font-bold text-slate-900">پیام‌ها</h2>
        <TicketConversation messages={messages} />
      </section>

      <Card className="border-violet-200 bg-violet-50/40">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm text-violet-700">پیام جدید</CardTitle>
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
