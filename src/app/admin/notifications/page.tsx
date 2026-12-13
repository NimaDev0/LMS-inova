import type { Metadata } from "next";
import Link from "next/link";
import { Bell, Inbox, Search, Users } from "lucide-react";
import { requireAdmin } from "@/lib/guards";
import { db } from "@/lib/db";
import { StatCard } from "@/components/shared/stat-card";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/inputs";
import {
  GroupBroadcastList,
  GroupNotificationForm,
} from "@/components/notifications/group-notification-form";
import { listGroupBroadcasts, GROUP_NOTIFICATION_PAGE_SIZE } from "@/lib/group-notifications";
import { randomUUID } from "node:crypto";
import { ROLE_LABELS, notificationTypeLabel } from "@/lib/validation";
import { AdminNotificationManager } from "@/components/notifications/admin-notification-manager";
import {
  AdminGlobalNotifications,
  type GlobalNotificationRow,
} from "@/components/notifications/admin-global-notifications";
import { buildGlobalNotificationWhere } from "@/lib/notification-inbox";
import { jalaliStringToStorageDate } from "@/lib/jalali";
import { faNumber, formatJalaliDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "اعلان‌های سامانه" };

const PAGE_SIZE = 20;
const DAY_MS = 24 * 60 * 60 * 1000;

const ROLE_TONES: Record<string, string> = {
  ADMIN: "bg-rose-50 text-rose-700",
  TEACHER: "bg-blue-50 text-blue-700",
  STUDENT: "bg-emerald-50 text-emerald-700",
};

interface PageParams {
  q?: string;
  state?: string;
  role?: string;
  type?: string;
  from?: string;
  to?: string;
  page?: string;
  broadcastPage?: string;
}

export default async function AdminNotificationsPage({
  searchParams,
}: {
  searchParams: Promise<PageParams>;
}) {
  const admin = await requireAdmin();
  const params = await searchParams;

  const q = (params.q ?? "").trim();
  const state =
    params.state === "unread" || params.state === "read" ? params.state : "all";
  const role = ["ADMIN", "TEACHER", "STUDENT"].includes(params.role ?? "")
    ? (params.role as string)
    : "";
  const type = (params.type ?? "").trim();
  const fromDate = params.from ? jalaliStringToStorageDate(params.from) : null;
  const toRaw = params.to ? jalaliStringToStorageDate(params.to) : null;
  const toDate = toRaw ? new Date(toRaw.getTime() + DAY_MS) : null;

  const where = buildGlobalNotificationWhere({
    q,
    state,
    role,
    type,
    from: fromDate,
    to: toDate,
  });

  const filteredTotal = await db.notification.count({ where });
  const pageCount = Math.max(1, Math.ceil(filteredTotal / PAGE_SIZE));
  const requestedPage = Number(params.page);
  const page = Number.isInteger(requestedPage) && requestedPage > 0
    ? Math.min(requestedPage, pageCount)
    : 1;

  const broadcastPage = Number(params.broadcastPage) || 1;

  const [items, typeGroups, globalTotal, globalUnread, personalItems, broadcastCourses, broadcastGroups, broadcasts] =
    await Promise.all([
      db.notification.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
        include: { user: { select: { fullName: true, role: true } } },
      }),
      db.notification.groupBy({ by: ["type"], _count: { _all: true }, orderBy: { type: "asc" } }),
      db.notification.count(),
      db.notification.count({ where: { isRead: false } }),
      db.notification.findMany({
        where: { userId: admin.id },
        orderBy: { createdAt: "desc" },
        take: 50,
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
      // آپدیت ۲۶ — گزینه‌های فرم اعلان گروهی
      db.course.findMany({ orderBy: { title: "asc" }, select: { id: true, title: true } }),
      db.courseGroup.findMany({
        orderBy: [{ courseId: "asc" }, { letter: "asc" }, { term: "asc" }],
        select: {
          id: true,
          courseId: true,
          code: true,
          _count: { select: { enrollments: true } },
        },
      }),
      listGroupBroadcasts({ page: broadcastPage }),
    ]);

  const globalRows: GlobalNotificationRow[] = items.map((item) => ({
    id: item.id,
    type: item.type,
    title: item.title,
    body: item.body,
    isRead: item.isRead,
    createdAtISO: item.createdAt.toISOString(),
    userName: item.user.fullName,
    roleLabel: ROLE_LABELS[item.user.role] ?? item.user.role,
    roleTone: ROLE_TONES[item.user.role] ?? "bg-slate-100 text-slate-600",
  }));

  function pageHref(target: number): string {
    const query = new URLSearchParams();
    if (q) query.set("q", q);
    if (state !== "all") query.set("state", state);
    if (role) query.set("role", role);
    if (type) query.set("type", type);
    if (params.from) query.set("from", params.from);
    if (params.to) query.set("to", params.to);
    if (target > 1) query.set("page", String(target));
    const qs = query.toString();
    return `/admin/notifications${qs ? `?${qs}` : ""}`;
  }

  const firstRow = filteredTotal === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const lastRow = Math.min(page * PAGE_SIZE, filteredTotal);
  const roleTotal = globalTotal;
  const activeFilters = Boolean(q || state !== "all" || role || type || params.from || params.to);

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="flex items-center gap-2 text-2xl font-extrabold text-slate-900">
          <Bell className="size-6 text-violet-500" />
          اعلان‌های سامانه
        </h1>
        <p className="text-sm text-slate-500">
          مدیریت صندوق شخصی و مدیریت سراسری اعلان‌های همه کاربران — هنرجو، مدرس و ادمین
        </p>
      </header>

      <GroupNotificationForm
        courses={broadcastCourses}
        groups={broadcastGroups.map((group) => ({
          id: group.id,
          courseId: group.courseId,
          code: group.code,
          enrollmentCount: group._count.enrollments,
        }))}
        requestId={randomUUID()}
        scopeLabel="مدیر سامانه — همه دوره‌ها و گروه‌ها"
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
                    <Link href={`/admin/notifications?broadcastPage=${broadcasts.page - 1}`}>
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
                    <Link href={`/admin/notifications?broadcastPage=${broadcasts.page + 1}`}>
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

      <section className="space-y-3">
        <h2 className="text-sm font-bold text-slate-800">اعلان‌های شخصی من</h2>
        <AdminNotificationManager
          items={personalItems.map((item) => ({
            id: item.id,
            type: item.type,
            title: item.title,
            body: item.body,
            href: item.href,
            isRead: item.isRead,
            createdAtISO: item.createdAt.toISOString(),
          }))}
        />
      </section>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard icon={Bell} value={faNumber(roleTotal)} label="کل اعلان‌ها" tone="violet" />
        <StatCard icon={Inbox} value={faNumber(globalUnread)} label="خوانده‌نشده" tone="amber" />
        <StatCard
          icon={Users}
          value={faNumber(roleTotal - globalUnread)}
          label="خوانده‌شده"
          tone="emerald"
        />
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-800">
            <Users className="size-4 text-violet-500" />
            مدیریت سراسری اعلان‌های کاربران
          </h2>
          <span className="rounded-full bg-surface-inset px-2.5 py-1 text-[11px] font-bold text-muted-foreground">
            {faNumber(filteredTotal)} نتیجه
            {activeFilters ? " با فیلترهای فعلی" : ""}
          </span>
        </div>

        <Card className="p-4">
          <form className="grid gap-3 lg:grid-cols-12" action="/admin/notifications">
            <div className="relative lg:col-span-4">
              <Search className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
              <Input
                name="q"
                defaultValue={q}
                placeholder="جست‌وجو در عنوان و متن اعلان…"
                className="ps-9"
                aria-label="جست‌وجو در عنوان و متن اعلان"
              />
            </div>

            <div className="lg:col-span-2">
              <NativeSelect name="state" defaultValue={state} aria-label="وضعیت خوانده‌شدن">
                <option value="all">همه اعلان‌ها</option>
                <option value="unread">فقط خوانده‌نشده‌ها</option>
                <option value="read">فقط خوانده‌شده‌ها</option>
              </NativeSelect>
            </div>

            <div className="lg:col-span-2">
              <NativeSelect name="role" defaultValue={role} aria-label="نقش دریافت‌کننده">
                <option value="">همه نقش‌ها</option>
                <option value="STUDENT">اعلان‌های هنرجویان</option>
                <option value="TEACHER">اعلان‌های مدرس‌ها</option>
                <option value="ADMIN">اعلان‌های ادمین‌ها</option>
              </NativeSelect>
            </div>

            <div className="lg:col-span-2">
              <NativeSelect name="type" defaultValue={type} aria-label="نوع اعلان">
                <option value="">همه نوع‌ها</option>
                {typeGroups.map((group) => (
                  <option key={group.type} value={group.type}>
                    {notificationTypeLabel(group.type)} ({faNumber(group._count._all)})
                  </option>
                ))}
              </NativeSelect>
            </div>

            <div className="flex gap-2 lg:col-span-2">
              <Input
                name="from"
                defaultValue={params.from ?? ""}
                placeholder="از تاریخ ۱۴۰۵/۰۹/۰۱"
                aria-label="از تاریخ (شمسی)"
                inputMode="numeric"
                className="text-xs"
              />
              <Input
                name="to"
                defaultValue={params.to ?? ""}
                placeholder="تا تاریخ ۱۴۰۵/۰۹/۳۰"
                aria-label="تا تاریخ (شمسی)"
                inputMode="numeric"
                className="text-xs"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 lg:col-span-12">
              <Button type="submit" variant="outline" size="sm">
                اعمال فیلتر
              </Button>
              {activeFilters ? (
                <Button asChild variant="ghost" size="sm">
                  <Link href="/admin/notifications">پاک‌کردن فیلترها</Link>
                </Button>
              ) : null}
              <span className="text-[11px] text-muted-foreground">
                تاریخ‌ها شمسی و به شکل ۱۴۰۵/۰۹/۱۰ وارد شوند.
              </span>
            </div>
          </form>
        </Card>

        <AdminGlobalNotifications
          items={globalRows}
          totals={{
            all: globalTotal,
            unread: globalUnread,
            read: globalTotal - globalUnread,
          }}
        />

        {filteredTotal > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 py-2">
            <span className="text-[11px] font-semibold text-muted-foreground">
              نمایش {faNumber(firstRow)} تا {faNumber(lastRow)} از {faNumber(filteredTotal)} اعلان —
              صفحه {faNumber(page)} از {faNumber(pageCount)}
            </span>
            <div className="flex items-center gap-1.5">
              {page > 1 ? (
                <Button asChild variant="outline" size="sm">
                  <Link href={pageHref(page - 1)}>قبلی</Link>
                </Button>
              ) : (
                <Button variant="outline" size="sm" disabled>
                  قبلی
                </Button>
              )}
              {page < pageCount ? (
                <Button asChild variant="outline" size="sm">
                  <Link href={pageHref(page + 1)}>بعدی</Link>
                </Button>
              ) : (
                <Button variant="outline" size="sm" disabled>
                  بعدی
                </Button>
              )}
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}
