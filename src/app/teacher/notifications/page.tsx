import type { Metadata } from "next";
import { randomUUID } from "node:crypto";
import { Bell } from "lucide-react";
import { requireTeacher } from "@/lib/guards";
import { db } from "@/lib/db";
import { getTeacherGroupPairs } from "@/lib/course-groups";
import {
  TEACHER_BROADCAST_PAGE_SIZE,
  listGroupBroadcasts,
} from "@/lib/group-notifications";
import {
  TEACHER_NOTIFICATION_PAGE_SIZE,
  listTeacherNotifications,
} from "@/lib/teacher-notifications";
import { parseServerPage } from "@/lib/pagination";
import { NotificationInbox } from "@/components/notifications/notification-inbox";
import { GroupNotificationForm } from "@/components/notifications/group-notification-form";
import { TeacherBroadcastManager } from "@/components/notifications/teacher-broadcast-manager";
import { ServerPagination } from "@/components/shared/server-pagination";
import { Card } from "@/components/ui/card";
import { faNumber, formatJalaliDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "اعلان‌ها" };

export default async function TeacherNotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; broadcastPage?: string }>;
}) {
  const teacher = await requireTeacher();
  const params = await searchParams;
  const inboxPage = parseServerPage(params.page);
  const broadcastPage = parseServerPage(params.broadcastPage);

  // آپدیت ۲۶ — فقط گروه‌های تخصیص‌یافته به همین مدرس
  const [groupPairs, inbox, broadcasts] = await Promise.all([
    getTeacherGroupPairs(teacher.id),
    listTeacherNotifications({ teacherId: teacher.id, page: inboxPage }),
    listGroupBroadcasts({
      actorId: teacher.id,
      page: broadcastPage,
      pageSize: TEACHER_BROADCAST_PAGE_SIZE,
    }),
  ]);

  const groupIds = groupPairs.map((pair) => pair.groupId);
  const courses = Array.from(
    new Map(groupPairs.map((pair) => [pair.courseId, pair.courseTitle])).entries()
  ).map(([id, title]) => ({ id, title }));

  const groups =
    groupIds.length > 0
      ? await db.courseGroup.findMany({
          where: { id: { in: groupIds } },
          orderBy: [{ courseId: "asc" }, { letter: "asc" }, { term: "asc" }],
          select: {
            id: true,
            courseId: true,
            code: true,
            _count: { select: { enrollments: true } },
          },
        })
      : [];

  // حفظ پارامتر صفحه بخش دیگر در لینک‌های صفحه‌بندی
  const inboxParams =
    broadcasts.page > 1 ? { broadcastPage: String(broadcasts.page) } : {};
  const broadcastParams = inbox.page > 1 ? { page: String(inbox.page) } : {};

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <h1 className="flex items-center gap-2 text-2xl font-extrabold text-slate-900">
          <Bell className="size-6 text-violet-500" />
          اعلان‌ها
        </h1>
        <p className="text-sm text-slate-500">
          صندوق اعلان‌های شخصی و ارسال اعلان به هنرجویان گروه‌های تخصیص‌یافته —
          حذف اعلان شخصی به سوابق آموزشی و Audit Log آسیبی نمی‌زند.
        </p>
      </header>

      <GroupNotificationForm
        courses={courses}
        groups={groups.map((group) => ({
          id: group.id,
          courseId: group.courseId,
          code: group.code,
          enrollmentCount: group._count.enrollments,
        }))}
        requestId={randomUUID()}
        scopeLabel="فقط گروه‌های تخصیص‌یافته به شما"
      />

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-800">اعلان‌های گروهی ارسال‌شده</h2>
          <span className="rounded-full bg-surface-inset px-2.5 py-1 text-[11px] font-bold text-muted-foreground">
            {faNumber(broadcasts.total)} ارسال
          </span>
        </div>
        <Card className="p-4">
          <TeacherBroadcastManager
            rows={broadcasts.rows.map((row) => ({
              id: row.id,
              actorName: row.actorName,
              title: row.title,
              courseTitle: row.courseTitle,
              groupCodes: row.groupCodes,
              recipients: row.recipients,
              createdAtLabel: formatJalaliDateTime(row.createdAt),
            }))}
            page={broadcasts.page}
            inboxPage={inbox.page}
          />
        </Card>
        {broadcasts.totalPages > 1 ? (
          <div className="rounded-xl border border-border bg-card">
            <ServerPagination
              basePath="/teacher/notifications"
              params={broadcastParams}
              page={broadcasts.page}
              totalPages={broadcasts.totalPages}
              total={broadcasts.total}
              pageSize={TEACHER_BROADCAST_PAGE_SIZE}
              pageParam="broadcastPage"
              itemLabel="ارسال"
              ariaLabel="صفحه‌بندی اعلان‌های گروهی ارسال‌شده"
            />
          </div>
        ) : null}
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-bold text-slate-800">اعلان‌های من</h2>
        <NotificationInbox
          items={inbox.items.map((item) => ({
            id: item.id,
            type: item.type,
            title: item.title,
            body: item.body,
            href: item.href,
            isRead: item.isRead,
            createdAtISO: item.createdAt.toISOString(),
          }))}
          totalCount={inbox.total}
          unreadCount={inbox.unread}
          emptyText="اعلانی برای شما ثبت نشده است."
        />
        {inbox.totalPages > 1 ? (
          <div className="rounded-xl border border-border bg-card">
            <ServerPagination
              basePath="/teacher/notifications"
              params={inboxParams}
              page={inbox.page}
              totalPages={inbox.totalPages}
              total={inbox.total}
              pageSize={TEACHER_NOTIFICATION_PAGE_SIZE}
              itemLabel="اعلان"
              ariaLabel="صفحه‌بندی اعلان‌های من"
            />
          </div>
        ) : null}
      </section>
    </div>
  );
}
