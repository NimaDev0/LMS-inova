import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowRight,
  ChevronLeft,
  History,
  Search,
  Settings2,
  UserSearch,
} from "lucide-react";
import { requireAdmin } from "@/lib/guards";
import { db } from "@/lib/db";
import { getDefaultDurationMinutes, sweepExpiredSessions } from "@/lib/attendance";
import { DefaultDurationForm } from "@/components/attendance/default-duration-form";
import { AttendanceAuditLogPanel } from "@/components/attendance/audit-log-panel";
import {
  listAttendanceAuditLog,
  parseAttendanceAuditPage,
} from "@/lib/attendance-audit-log";
import { ATTENDANCE_AUDIT_PAGE_SIZE } from "@/lib/attendance-audit-shared";
import { ATTENDANCE_STATUS_LABELS } from "@/lib/validation";
import { AttendanceStatusBadge } from "@/components/attendance/status-badge";
import {
  ATTENDANCE_LIST_PAGE_SIZE,
  listCourseRecords,
  parseRecordStatusFilter,
} from "@/lib/attendance-overview";
import { getAttendanceCourse } from "@/lib/attendance-groups";
import { parsePositiveInt } from "@/lib/group-sessions-types";
import { parseServerPage } from "@/lib/pagination";
import { EmptyState } from "@/components/shared/empty-state";
import { ServerPagination } from "@/components/shared/server-pagination";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, NativeSelect } from "@/components/ui/inputs";
import { faNumber, formatJalaliDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "تنظیمات و سوابق دوره" };

const BASE_PATH = "/admin/attendance";

/**
 * تنظیمات و سوابق دوره — حفظ قابلیت‌های پیشین بدون شلوغ‌کردن مسیر
 * «انتخاب گروه ← جلسات»:
 * - مدت پیش‌فرض جلسه (فقط ادمین)
 * - جست‌وجوی سوابق هنرجویان دوره، با فیلتر گروه‌های همین دوره
 * - Audit Log تغییرات همین دوره با جست‌وجو و صفحه‌بندی سمت سرور
 * همه داده‌ها با `courseId` محدود شده‌اند و هیچ داده‌ای از دوره دیگر خوانده
 * نمی‌شود؛ گروه ارسالی از کلاینت فقط در صورت تعلق به همین دوره معتبر است.
 */
export default async function AdminAttendanceCourseSettingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<{
    page?: string;
    q?: string;
    rstatus?: string;
    groupId?: string;
    aq?: string;
    auditPage?: string;
  }>;
}) {
  await requireAdmin();
  await sweepExpiredSessions();

  const { courseId: rawCourseId } = await params;
  const courseId = parsePositiveInt(rawCourseId);
  if (!courseId) notFound();

  const course = await getAttendanceCourse(courseId);
  if (!course) notFound();

  const query = await searchParams;
  const q = (query.q ?? "").trim();
  const aq = (query.aq ?? "").trim();
  const recordStatus = parseRecordStatusFilter(query.rstatus);
  const requestedGroupId = parsePositiveInt(query.groupId);

  const groups = await db.courseGroup.findMany({
    where: { courseId },
    orderBy: [{ letter: "asc" }, { term: "asc" }, { code: "asc" }, { id: "asc" }],
    select: { id: true, code: true, isActive: true },
  });

  const selectedGroupId = requestedGroupId
    ? groups.find((group) => group.id === requestedGroupId)?.id ?? null
    : null;
  const groupIds = selectedGroupId ? [selectedGroupId] : undefined;

  const [records, defaultDuration, auditLog] = await Promise.all([
    listCourseRecords({
      courseId,
      groupIds,
      q,
      status: recordStatus,
      page: parseServerPage(query.page),
    }),
    getDefaultDurationMinutes(),
    listAttendanceAuditLog({
      q: aq,
      courseId,
      page: parseAttendanceAuditPage(query.auditPage),
    }),
  ]);

  const settingsPath = `${BASE_PATH}/course/${courseId}/settings`;

  return (
    <div className="admin-page admin-attendance">
      <nav className="panel-crumbs" aria-label="مسیر صفحه">
        <Link href={BASE_PATH}>
          <ArrowRight aria-hidden="true" />
          حضور و غیاب
        </Link>
        <Link href={`${BASE_PATH}/course/${courseId}`}>
          <ChevronLeft aria-hidden="true" />
          {course.title}
        </Link>
        <span aria-current="page">
          <ChevronLeft aria-hidden="true" />
          تنظیمات و سوابق
        </span>
      </nav>

      <header className="admin-heading admin-heading-row">
        <div className="min-w-0 space-y-1">
          <h1>
            <Settings2 aria-hidden="true" />
            تنظیمات و سوابق دوره
          </h1>
          <p className="break-words text-sm font-semibold text-secondary-foreground">
            {course.title}
          </p>
        </div>
        <Button asChild variant="outline" className="w-full sm:w-auto">
          <Link href={`${BASE_PATH}/course/${courseId}`}>
            <ArrowRight />
            بازگشت به گروه‌های دوره
          </Link>
        </Button>
      </header>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <Settings2 className="size-4 text-primary" aria-hidden="true" />
            مدت پیش‌فرض جلسه
          </CardTitle>
        </CardHeader>
        <CardContent>
          <DefaultDurationForm defaultMinutes={defaultDuration} />
          <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
            اگر مدرس هنگام شروع جلسه مدت اختصاصی تعیین نکند، این مقدار استفاده می‌شود. پس از پایان
            مدت، جلسه به‌صورت خودکار و سرورمحور بسته می‌شود.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2 text-sm">
            <UserSearch className="size-4 text-primary" aria-hidden="true" />
            سوابق هنرجویان دوره
            <span className="rounded-full bg-surface-inset px-2 py-0.5 text-[10px] font-bold tabular-nums text-secondary-foreground">
              {faNumber(records.total)} رکورد
            </span>
          </CardTitle>
          <form
            method="get"
            action={settingsPath}
            className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4"
          >
            <Input
              name="q"
              defaultValue={q}
              placeholder="جست‌وجوی نام هنرجو…"
              className="min-h-10"
              aria-label="جست‌وجوی نام هنرجو"
            />
            <NativeSelect
              name="rstatus"
              defaultValue={recordStatus ?? ""}
              className="min-h-10"
              aria-label="فیلتر وضعیت حضور"
            >
              <option value="">همه وضعیت‌ها</option>
              {Object.entries(ATTENDANCE_STATUS_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </NativeSelect>
            <NativeSelect
              name="groupId"
              defaultValue={selectedGroupId ?? ""}
              className="min-h-10"
              aria-label="فیلتر گروه"
            >
              <option value="">همه گروه‌های دوره</option>
              {groups.map((group) => (
                <option key={group.id} value={group.id}>
                  {group.code}
                  {group.isActive ? "" : " (غیرفعال)"}
                </option>
              ))}
            </NativeSelect>
            <div className="flex items-center gap-2">
              <Button type="submit" variant="outline" className="min-h-10 flex-1">
                <Search />
                جست‌وجوی سوابق
              </Button>
              <Button asChild variant="ghost" size="sm" className="min-h-10">
                <Link href={settingsPath}>حذف</Link>
              </Button>
            </div>
          </form>
        </CardHeader>
        <CardContent className="p-0">
          {records.items.length === 0 ? (
            <div className="p-5">
              <EmptyState
                icon={UserSearch}
                title="سابقه‌ای مطابق فیلتر پیدا نشد"
                description="فیلترها را تغییر دهید یا جست‌وجو را حذف کنید."
              />
            </div>
          ) : (
            <>
              <div className="hidden md:block">
                <ul className="divide-y divide-border/70">
                  {records.items.map((record) => (
                    <li
                      key={record.id}
                      className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3"
                    >
                      <span className="min-w-0 flex-1 break-words text-sm font-semibold text-foreground">
                        {record.studentName}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        جلسه {faNumber(record.sessionOrder + 1)} — {record.sessionTitle}
                      </span>
                      <AttendanceStatusBadge status={record.status} />
                      <span className="text-[11px] text-muted-foreground">
                        {record.recordedAt ? formatJalaliDateTime(record.recordedAt) : "—"}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
              <ul className="divide-y divide-border/70 md:hidden">
                {records.items.map((record) => (
                  <li key={record.id} className="min-w-0 space-y-2 px-4 py-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <p className="min-w-0 break-words text-sm font-bold text-foreground">
                        {record.studentName}
                      </p>
                      <AttendanceStatusBadge status={record.status} />
                    </div>
                    <p className="break-words text-[11px] text-muted-foreground">
                      جلسه {faNumber(record.sessionOrder + 1)} — {record.sessionTitle}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      ثبت: {record.recordedAt ? formatJalaliDateTime(record.recordedAt) : "—"}
                    </p>
                  </li>
                ))}
              </ul>
            </>
          )}
          <ServerPagination
            basePath={settingsPath}
            params={{
              q,
              rstatus: recordStatus ?? "",
              groupId: selectedGroupId ? String(selectedGroupId) : "",
            }}
            page={records.page}
            totalPages={records.totalPages}
            total={records.total}
            pageSize={ATTENDANCE_LIST_PAGE_SIZE}
            itemLabel="رکورد"
            ariaLabel="صفحه‌بندی سوابق هنرجویان دوره"
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2 text-sm">
            <History className="size-4 text-primary" aria-hidden="true" />
            سابقه تغییرات این دوره (Audit Log)
            <span className="rounded-full bg-surface-inset px-2 py-0.5 text-[10px] font-bold tabular-nums text-secondary-foreground">
              {faNumber(auditLog.total)} رکورد
            </span>
          </CardTitle>
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            فقط سابقه تغییرات این دوره است؛ حذف رکورد هیچ اثری روی وضعیت حضور هنرجویان و جلسات
            ندارد.
          </p>
          <form
            method="get"
            action={settingsPath}
            className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_auto]"
          >
            <Input
              name="aq"
              defaultValue={aq}
              placeholder="جست‌وجوی نام هنرجو، کاربر یا توضیح…"
              className="min-h-10"
              aria-label="جست‌وجو در سابقه تغییرات"
            />
            <div className="flex items-center gap-2">
              <Button type="submit" variant="outline" className="min-h-10 flex-1">
                <Search />
                جست‌وجو
              </Button>
              <Button asChild variant="ghost" size="sm" className="min-h-10">
                <Link href={settingsPath}>حذف</Link>
              </Button>
            </div>
          </form>
        </CardHeader>
        <CardContent className="p-0">
          <AttendanceAuditLogPanel
            items={auditLog.items.map((log) => ({
              id: log.id,
              actionLabel: log.actionLabel,
              actorName: log.actorName,
              actorRole: log.actorRole,
              studentName: log.studentName,
              statusChangeLabel:
                log.previousStatus || log.newStatus
                  ? `${ATTENDANCE_STATUS_LABELS[log.previousStatus ?? ""] ?? "—"} ← ${
                      ATTENDANCE_STATUS_LABELS[log.newStatus ?? ""] ?? log.newStatus ?? "—"
                    }`
                  : "—",
              details: log.details,
              createdAtLabel: formatJalaliDateTime(log.createdAt),
            }))}
            page={auditLog.page}
            totalPages={auditLog.totalPages}
            total={auditLog.total}
            pageSize={ATTENDANCE_AUDIT_PAGE_SIZE}
            basePath={settingsPath}
            filters={{ aq }}
          />
        </CardContent>
      </Card>
    </div>
  );
}
