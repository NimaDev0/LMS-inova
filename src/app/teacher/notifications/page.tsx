import type { Metadata } from "next";
import Link from "next/link";
import { randomUUID } from "node:crypto";
import { Bell } from "lucide-react";
import { requireTeacher } from "@/lib/guards";
import { db } from "@/lib/db";
import { getTeacherGroupPairs } from "@/lib/course-groups";
import { GROUP_NOTIFICATION_PAGE_SIZE, listGroupBroadcasts } from "@/lib/group-notifications";
import { NotificationInbox } from "@/components/notifications/notification-inbox";
import {
  GroupBroadcastList,
  GroupNotificationForm,
} from "@/components/notifications/group-notification-form";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { faNumber, formatJalaliDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "اعلان‌ها" };

export default async function TeacherNotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ broadcastPage?: string }>;
}) {
  const teacher = await requireTeacher();
  const params = await searchParams;
  const broadcastPage = Number(params.broadcastPage) || 1;

  // آپدیت ۲۶ — فقط گروه‌های تخصیص‌یافته به همین مدرس
  const groupPairs = await getTeacherGroupPairs(teacher.id);
  const groupIds = groupPairs.map((pair) => pair.groupId);
  const courses = Array.from(
    new Map(groupPairs.map((pair) => [pair.courseId, pair.courseTitle])).entries()
  ).map(([id, title]) => ({ id, title }));

  const [items, groups, broadcasts] = await Promise.all([
    db.notification.findMany({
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
    }),
    groupIds.length > 0
      ? db.courseGroup.findMany({
          where: { id: { in: groupIds } },
          orderBy: [{ courseId: "asc" }, { letter: "asc" }, { term: "asc" }],
          select: {
            id: true,
            courseId: true,
            code: true,
            _count: { select: { enrollments: true } },
          },
        })
      : Promise.resolve([]),
    listGroupBroadcasts({ actorId: teacher.id, page: broadcastPage }),
  ]);

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <h1 className="flex items-center gap-2 text-2xl font-extrabold text-slate-900">
          <Bell className="size-6 text-violet-500" />
          اعلان‌ها
        </h1>
        <p className="text-sm text-slate-500">
          صندوق اعلان‌های شخصی و ارسال اعلان به هنرجویان گروه‌های تخصیص‌یافته —
          حذف اعلان‌ها به سوابق آموزشی و Audit Log آسیبی نمی‌زند.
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
          <GroupBroadcastList
            rows={broadcasts.rows.map((row) => ({
              id: row.id,
              actorName: row.actorName,
              title: row.title,
              courseTitle: row.courseTitle,
              groupCodes: row.groupCodes,
              recipients: row.recipients,
              createdAtLabel: formatJalaliDateTime(row.createdAt),
            }))}
          />
          {broadcasts.total > GROUP_NOTIFICATION_PAGE_SIZE ? (
            <div className="mt-3 flex items-center justify-between gap-2">
              <span className="text-[11px] text-muted-foreground">
                صفحه {faNumber(broadcasts.page)} از {faNumber(broadcasts.totalPages)}
              </span>
              <div className="flex items-center gap-1.5">
                {broadcasts.page > 1 ? (
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/teacher/notifications?broadcastPage=${broadcasts.page - 1}`}>
                      قبلی
                    </Link>
                  </Button>
                ) : (
                  <Button variant="outline" size="sm" disabled>
                    قبلی
                  </Button>
                )}
                {broadcasts.page < broadcasts.totalPages ? (
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/teacher/notifications?broadcastPage=${broadcasts.page + 1}`}>
                      بعدی
                    </Link>
                  </Button>
                ) : (
                  <Button variant="outline" size="sm" disabled>
                    بعدی
                  </Button>
                )}
              </div>
            </div>
          ) : null}
        </Card>
      </section>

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
