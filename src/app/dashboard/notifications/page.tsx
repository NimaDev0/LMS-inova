import type { Metadata } from "next";
import { Bell } from "lucide-react";
import { requireStudent } from "@/lib/guards";
import {
  STUDENT_NOTIFICATION_PAGE_SIZE,
  listStudentNotifications,
} from "@/lib/student-notifications";
import { parseServerPage } from "@/lib/pagination";
import { NotificationInbox } from "@/components/notifications/notification-inbox";
import { ServerPagination } from "@/components/shared/server-pagination";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "اعلان‌های من" };

export default async function StudentNotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string | string[] }>;
}) {
  const student = await requireStudent();
  const params = await searchParams;
  const page = parseServerPage(params.page);

  // شناسه هنرجو فقط از Session سمت سرور خوانده می‌شود؛ پارامتر آدرس فقط شماره صفحه است
  const inbox = await listStudentNotifications({ studentId: student.id, page });

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <h1 className="flex items-center gap-2 text-2xl font-extrabold text-slate-900">
          <Bell className="size-6 text-violet-500" />
          اعلان‌های من
        </h1>
        <p className="text-sm text-slate-500">
          اعلان‌های حضور و غیاب، تکالیف و امتیازات — حذف اعلان اثری بر سوابق اصلی ندارد.
        </p>
      </header>

      <NotificationInbox
        items={inbox.items.map((item) => ({
          id: item.id,
          type: item.type,
          title: item.title,
          body: item.body,
          href: item.href,
          isRead: item.isRead,
          createdAtISO: item.createdAt.toISOString(),
          contextLabel: item.contextLabel,
        }))}
        totalCount={inbox.total}
        unreadCount={inbox.unread}
      />

      {inbox.totalPages > 1 ? (
        <div className="rounded-xl border border-border bg-card">
          <ServerPagination
            basePath="/dashboard/notifications"
            params={{}}
            page={inbox.page}
            totalPages={inbox.totalPages}
            total={inbox.total}
            pageSize={STUDENT_NOTIFICATION_PAGE_SIZE}
            itemLabel="اعلان"
            ariaLabel="صفحه‌بندی اعلان‌های من"
          />
        </div>
      ) : null}
    </div>
  );
}
