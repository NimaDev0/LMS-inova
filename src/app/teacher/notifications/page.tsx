import type { Metadata } from "next";
import { Bell } from "lucide-react";
import { requireTeacher } from "@/lib/guards";
import { db } from "@/lib/db";
import { NotificationInbox } from "@/components/notifications/notification-inbox";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "اعلان‌های من" };

export default async function TeacherNotificationsPage() {
  const teacher = await requireTeacher();

  const items = await db.notification.findMany({
    where: { userId: teacher.id },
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
    },
  });

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <h1 className="flex items-center gap-2 text-2xl font-extrabold text-slate-900">
          <Bell className="size-6 text-violet-500" />
          اعلان‌های من
        </h1>
        <p className="text-sm text-slate-500">
          صندوق اعلان‌های شخصی شما — حذف اعلان‌ها به سوابق آموزشی و Audit Log آسیبی نمی‌زند.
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
        }))}
        emptyText="اعلانی برای شما ثبت نشده است."
      />
    </div>
  );
}
