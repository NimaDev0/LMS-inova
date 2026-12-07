import Link from "next/link";
import { LifeBuoy, MessageSquare, Plus } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { TicketConversation, type TicketMessageView } from "@/components/tickets/conversation";
import { TicketReplyForm } from "@/components/tickets/reply-form";
import { TICKET_STATUS_LABELS } from "@/lib/validation";
import { formatJalaliDateTime, faNumber } from "@/lib/utils";

export interface SupportTicketItem {
  id: number;
  subject: string;
  status: string;
  updatedAt: string;
  courseTitle: string | null;
  counterpartName: string | null;
  counterpartLabel: string;
  messages: TicketMessageView[];
  href: string;
  canReply: boolean;
  replyHint?: string;
}

/**
 * بخش «پیام و پشتیبانی» در صفحه اطلاعات شخصی.
 * از سیستم تیکت فعلی استفاده می‌کند؛ هیچ سیستم پیام‌رسانی موازی ساخته نشده است.
 */
export function SupportMessagesSection({
  tickets,
  role,
  maxFiles,
  maxMb,
  startHref,
}: {
  tickets: SupportTicketItem[];
  role: string;
  maxFiles: number;
  maxMb: number;
  startHref: string;
}) {
  const totalMessages = tickets.reduce((sum, ticket) => sum + ticket.messages.length, 0);

  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <CardTitle className="flex items-center gap-2 text-sm">
            <span className="icon-tile size-8 bg-[linear-gradient(140deg,#ffcf68,#e39a1c)] text-white">
              <LifeBuoy className="size-4" aria-hidden="true" />
            </span>
            پیام و پشتیبانی
          </CardTitle>
          <CardDescription>
            {role === "STUDENT"
              ? "مکالمات پشتیبانی شما با مدرس‌ها و مدیریت سامانه؛ می‌توانید همان‌جا مکالمه را ادامه دهید و فایل پیوست کنید."
              : "مکالمات پشتیبانی مرتبط با شما؛ می‌توانید همان‌جا پاسخ دهید و فایل پیوست کنید."}
          </CardDescription>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline">
            <MessageSquare />
            {faNumber(totalMessages)} پیام
          </Badge>
          <Button asChild size="sm" variant="outline">
            <Link href={startHref}>
              <Plus />
              {role === "STUDENT" ? "پیام جدید" : "همه پیام‌ها"}
            </Link>
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-3">
        {tickets.length === 0 ? (
          <div className="rounded-xl bg-surface-inset p-6 text-center">
            <LifeBuoy className="mx-auto size-7 text-muted-foreground/50" aria-hidden="true" />
            <p className="mt-2 text-xs font-bold text-foreground">هنوز مکالمه‌ای ثبت نشده است</p>
            <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
              از دکمه «پیام جدید» می‌توانید گفت‌وگو با پشتیبانی را آغاز کنید.
            </p>
          </div>
        ) : (
          tickets.map((ticket, index) => (
            <details
              key={ticket.id}
              className="group overflow-hidden rounded-xl border border-border bg-card"
              open={index === 0}
            >
              <summary className="flex cursor-pointer flex-wrap items-center gap-2 px-3 py-2.5 transition-colors hover:bg-secondary/50">
                <span className="icon-tile size-7 rounded-lg bg-surface-inset text-muted-foreground group-open:text-primary">
                  <MessageSquare className="size-3.5" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-bold text-foreground">
                    {ticket.subject}
                  </span>
                  <span className="mt-0.5 block truncate text-[10px] text-muted-foreground">
                    {ticket.courseTitle ? `${ticket.courseTitle} · ` : ""}
                    {ticket.counterpartName
                      ? `${ticket.counterpartLabel}: ${ticket.counterpartName} · `
                      : ""}
                    {formatJalaliDateTime(ticket.updatedAt)}
                  </span>
                </span>
                <Badge variant={ticket.status === "CLOSED" ? "secondary" : ticket.status === "ANSWERED" ? "success" : "warning"}>
                  {TICKET_STATUS_LABELS[ticket.status] ?? ticket.status}
                </Badge>
                <span className="text-[10px] font-semibold text-muted-foreground">
                  {faNumber(ticket.messages.length)} پیام
                </span>
              </summary>

              <div className="space-y-3 border-t border-border/70 bg-surface-inset/40 p-3">
                <TicketConversation messages={ticket.messages} />

                <div className="rounded-xl bg-card p-3">
                  <TicketReplyForm
                    ticketId={ticket.id}
                    maxFiles={maxFiles}
                    maxMb={maxMb}
                    disabled={!ticket.canReply}
                    disabledHint={ticket.replyHint ?? "امکان ارسال پیام در این مکالمه وجود ندارد."}
                  />
                </div>

                <div className="flex justify-end">
                  <Button asChild size="sm" variant="ghost">
                    <Link href={ticket.href}>مشاهده در بخش پیام‌ها</Link>
                  </Button>
                </div>
              </div>
            </details>
          ))
        )}
      </CardContent>
    </Card>
  );
}
