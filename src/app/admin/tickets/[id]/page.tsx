import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, BookOpen, GraduationCap, UserRound } from "lucide-react";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/guards";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { TicketStatusBadge } from "@/components/tickets/status-badge";
import { TicketConversation, type TicketMessageView } from "@/components/tickets/conversation";
import { TicketReplyForm } from "@/components/tickets/reply-form";
import { TicketStatusControls } from "@/components/tickets/status-controls";
import {
  MANAGEMENT_RECIPIENT_LABEL,
  MAX_TICKET_ATTACHMENTS,
  getTicketMaxUploadMb,
  ROLE_LABELS,
} from "@/lib/validation";
import { formatJalaliDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "پیام پشتیبانی" };

export default async function AdminTicketDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const admin = await requireAdmin();
  if (!admin) notFound();
  const { id } = await params;
  const ticketId = Number(id);
  if (!Number.isInteger(ticketId) || ticketId <= 0) notFound();

  // ادمین به همه تیکت‌ها دسترسی کامل دارد
  const ticket = await db.ticket.findUnique({
    where: { id: ticketId },
    include: {
      student: { select: { fullName: true, username: true, isActive: true } },
      teacher: { select: { fullName: true, username: true, isActive: true, role: true } },
      course: { select: { title: true } },
      messages: {
        orderBy: { createdAt: "asc" },
        include: { attachments: true },
      },
    },
  });
  if (!ticket) notFound();

  await db.notification.updateMany({
    where: { userId: admin.id, isRead: false, dedupeKey: { startsWith: `notif:ticket:${ticketId}:` } },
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
        <Link href="/admin/tickets" className="transition-colors hover:text-violet-600">
          پیام‌های پشتیبانی
        </Link>
        <ChevronLeft className="size-4" />
        <span className="truncate text-slate-700">{ticket.subject}</span>
      </nav>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-xl font-extrabold text-slate-900">{ticket.subject}</h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span>ایجاد: {formatJalaliDateTime(ticket.createdAt)}</span>
            <TicketStatusBadge status={ticket.status} />
            {ticket.closedAt ? (
              <span>بسته‌شده در {formatJalaliDateTime(ticket.closedAt)}</span>
            ) : null}
          </div>
        </div>
        <TicketStatusControls ticketId={ticket.id} status={ticket.status} />
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-sm text-slate-500">
              <GraduationCap className="size-4 text-violet-500" />
              هنرجو
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1 text-sm">
            <p className="font-bold text-slate-800">
              {ticket.student.fullName}
              {!ticket.student.isActive ? (
                <span className="ms-2 text-[11px] font-bold text-amber-600">(غیرفعال)</span>
              ) : null}
            </p>
            <p dir="ltr" className="text-start font-mono text-xs text-slate-400">
              {ticket.student.username}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-sm text-slate-500">
              <UserRound className="size-4 text-blue-500" />
              {ticket.teacher?.role === "ADMIN" ? MANAGEMENT_RECIPIENT_LABEL : "مدرس"}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1 text-sm">
            {ticket.teacher ? (
              <>
                <p className="font-bold text-slate-800">
                  {ticket.teacher.role === "ADMIN"
                    ? MANAGEMENT_RECIPIENT_LABEL
                    : ticket.teacher.fullName}
                </p>
                <p dir="ltr" className="text-start font-mono text-xs text-slate-400">
                  {ticket.teacher.username}
                </p>
              </>
            ) : (
              <p className="text-slate-400">مدرس حذف شده است</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-sm text-slate-500">
              <BookOpen className="size-4 text-emerald-500" />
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
            placeholder="پیام شما به‌عنوان مدیریت سامانه…"
            submitLabel="ارسال پیام"
          />
          <p className="mt-3 text-xs text-slate-400">
            پاسخ شما با نقش «{ROLE_LABELS.ADMIN}» برای هنرجو و مدرس قابل مشاهده است.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
