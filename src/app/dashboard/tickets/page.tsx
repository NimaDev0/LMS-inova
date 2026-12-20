import type { Metadata } from "next";
import { LifeBuoy, PlusCircle } from "lucide-react";
import { db } from "@/lib/db";
import { requireStudent } from "@/lib/guards";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/shared/empty-state";
import { TicketCreateForm } from "@/components/tickets/create-form";
import { TicketInboxList, type TicketInboxItem } from "@/components/tickets/inbox-list";
import { TicketPagination } from "@/components/tickets/pagination";
import {
  TICKETS_PAGE_SIZE,
  clampPage,
  inboxVisibilityFilter,
  parsePageParam,
} from "@/lib/ticket-inbox";
import { faNumber, formatJalaliDateTime } from "@/lib/utils";
import {
  MANAGEMENT_RECIPIENT_LABEL,
  MAX_TICKET_ATTACHMENTS,
  getTicketMaxUploadMb,
} from "@/lib/validation";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "پیام‌ها و پشتیبانی" };

export default async function StudentTicketsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const student = await requireStudent();
  const { page: pageParam } = await searchParams;

  // پیام‌هایی که هنرجو از صندوق خودش حذف نکرده است
  const where = { studentId: student.id, ...inboxVisibilityFilter(student.id) };

  // صفحه‌بندی سمت سرور: تعداد کل + فقط همان صفحه از دیتابیس
  const total = await db.ticket.count({ where });
  const totalPages = Math.max(1, Math.ceil(total / TICKETS_PAGE_SIZE));
  const page = clampPage(parsePageParam(pageParam), totalPages);

  const tickets = await db.ticket.findMany({
    where,
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * TICKETS_PAGE_SIZE,
    take: TICKETS_PAGE_SIZE,
    include: {
      course: { select: { title: true } },
      teacher: { select: { fullName: true, role: true } },
      _count: { select: { messages: true } },
    },
  });

  const items: TicketInboxItem[] = tickets.map((ticket) => ({
    id: ticket.id,
    href: `/dashboard/tickets/${ticket.id}`,
    subject: ticket.subject,
    status: ticket.status,
    courseTitle: ticket.course?.title ?? null,
    personName: null,
    teacherName: ticket.teacher
      ? ticket.teacher.role === "ADMIN"
        ? MANAGEMENT_RECIPIENT_LABEL
        : ticket.teacher.fullName
      : null,
    avatarInitial: "؟",
    messagesCount: ticket._count.messages,
    updatedLabel: formatJalaliDateTime(ticket.updatedAt),
  }));

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-extrabold text-foreground">پیام‌ها و پشتیبانی</h1>
        <p className="text-sm text-muted-foreground">
          ارسال پرسش به مدرس گروه خود یا مدیریت سامانه و پیگیری پاسخ‌ها همراه با امکان پیوست فایل
        </p>
      </header>

      <div className="grid gap-6 lg:grid-cols-5">
        {/* فرم پیام جدید */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <PlusCircle className="size-5 text-primary" aria-hidden="true" />
              پیام جدید
            </CardTitle>
            <CardDescription>
              مدرس گروه خود یا مدیریت سامانه را به‌عنوان گیرنده انتخاب کنید.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <TicketCreateForm
              maxFiles={MAX_TICKET_ATTACHMENTS}
              maxMb={getTicketMaxUploadMb()}
            />
          </CardContent>
        </Card>

        {/* پیام‌های قبلی */}
        <div className="space-y-3 lg:col-span-3">
          <h2 className="text-base font-bold text-foreground">
            پیام‌های من
            <span className="ms-2 text-sm font-medium text-muted-foreground">
              ({faNumber(total)} پیام)
            </span>
          </h2>

          {total === 0 ? (
            <EmptyState
              icon={LifeBuoy}
              title="هنوز پیامی نفرستاده‌اید"
              description="اولین پرسش خود را با فرم روبه‌رو برای مدرس گروه خود یا مدیریت سامانه ارسال کنید."
              className="min-h-56"
            />
          ) : (
            <>
              <TicketInboxList
                items={items}
                view="student"
                basePath="/dashboard/tickets"
                filterQuery=""
                page={page}
                pageSize={TICKETS_PAGE_SIZE}
                total={total}
              />
              <TicketPagination
                basePath="/dashboard/tickets"
                filterQuery=""
                page={page}
                totalPages={totalPages}
                total={total}
                pageSize={TICKETS_PAGE_SIZE}
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
