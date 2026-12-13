import type { Metadata } from "next";
import { Bell } from "lucide-react";
import { requireStudent } from "@/lib/guards";
import { db } from "@/lib/db";
import { NotificationInbox } from "@/components/notifications/notification-inbox";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "اعلان‌های من" };

export default async function StudentNotificationsPage() {
  const student = await requireStudent();

  const items = await db.notification.findMany({
    where: { userId: student.id },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: {
      id: true,
      type: true,
      title: true,
      body: true,
      href: true,
      isRead: true,
      createdAt: true,
      groupId: true,
    },
  });

  // آپدیت ۲۶ — «دوره - گروه» برای اعلان‌های گروهی
  const groupIds = Array.from(
    new Set(items.map((item) => item.groupId).filter((value): value is number => value !== null))
  );
  const groups =
    groupIds.length > 0
      ? await db.courseGroup.findMany({
          where: { id: { in: groupIds } },
          select: { id: true, code: true, course: { select: { title: true } } },
        })
      : [];
  const groupLabelById = new Map(
    groups.map((group) => [group.id, `${group.course.title} - ${group.code}`])
  );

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
        items={items.map((item) => ({
          id: item.id,
          type: item.type,
          title: item.title,
          body: item.body,
          href: item.href,
          isRead: item.isRead,
          createdAtISO: item.createdAt.toISOString(),
          contextLabel: item.groupId ? groupLabelById.get(item.groupId) ?? null : null,
        }))}
      />
    </div>
  );
}
