import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowRight,
  CalendarCheck,
  ChevronLeft,
  History,
  Search,
  UserSearch,
  Users,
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
import {
  ATTENDANCE_END_MODE_LABELS,
  ATTENDANCE_STATUS_LABELS,
} from "@/lib/validation";
import {
  AttendanceSessionStatusBadge,
  AttendanceStatusBadge,
} from "@/components/attendance/status-badge";
import {
  ATTENDANCE_LIST_PAGE_SIZE,
  getCourseAttendanceCounts,
  listCourseRecords,
  listCourseSessions,
  parseRecordStatusFilter,
  parseSessionStatusFilter,
} from "@/lib/attendance-overview";
import { parseServerPage } from "@/lib/pagination";
import { EmptyState } from "@/components/shared/empty-state";
import { ServerPagination } from "@/components/shared/server-pagination";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/inputs";
import { faNumber, formatJalaliDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "حضور و غیاب دوره" };

const BASE_PATH = "/admin/attendance";

/**
 * آپدیت ۱۸ — مدیریت حضور و غیاب یک دوره
 *
 * فقط با ورود به دوره اجرا می‌شود: جلسات (۱۰ مورد در هر صفحه) و سوابق هنرجویان
 * (جست‌وجو/فیلتر با صفحه‌بندی سمت سرور) همین‌جا از دیتابیس خوانده می‌شوند.
 * هیچ داده‌ای از دوره‌های دیگر بارگذاری نمی‌شود.
 */
export default async function AdminCourseAttendancePage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<{
    page?: string;
    status?: string;
    q?: string;
    rstatus?: string;
    rpage?: string;
    aq?: string;
    auditPage?: string;
    groupId?: string;
  }>;
}) {
  await requireAdmin();
  await sweepExpiredSessions();

  const { courseId: rawCourseId } = await params;
  const courseId = Number(rawCourseId);
  if (!Number.isInteger(courseId) || courseId <= 0) notFound();

  const query = await searchParams;
  const q = (query.q ?? "").trim();
  const aq = (query.aq ?? "").trim();
  const sessionStatus = parseSessionStatusFilter(query.status);
  const recordStatus = parseRecordStatusFilter(query.rstatus);
  const showRecords = Boolean(q || recordStatus);

  const course = await db.course.findUnique({
    where: { id: courseId },
    select: {
      id: true,
      title: true,
      groups: {
        orderBy: [{ letter: "asc" }, { term: "asc" }],
        select: { id: true, code: true, isActive: true },
      },
    },
  });
  if (!course) notFound();

  const selectedGroupIdRaw = Number(query.groupId);
  const selectedGroupId =
    Number.isInteger(selectedGroupIdRaw) &&
    selectedGroupIdRaw > 0 &&
    course.groups.some((group) => group.id === selectedGroupIdRaw)
      ? selectedGroupIdRaw
      : null;
  const groupIds = selectedGroupId
    ? [selectedGroupId]
    : course.groups.map((group) => group.id);

  const [sessions, counts, records, defaultDuration, auditLog] = await Promise.all([
    listCourseSessions({
      courseId,
      groupIds,
      status: sessionStatus,
      page: parseServerPage(query.page),
    }),
    getCourseAttendanceCounts(courseId, groupIds),
    showRecords
      ? listCourseRecords({
          courseId,
          groupIds,
          q,
          status: recordStatus,
          page: parseServerPage(query.rpage),
        })
      : Promise.resolve(null),
    getDefaultDurationMinutes(),
    listAttendanceAuditLog({
      q: aq,
      courseId,
      page: parseAttendanceAuditPage(query.auditPage),
    }),
  ]);

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <Link
          href={BASE_PATH}
          className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-violet-700"
        >
          <ArrowRight className="size-3.5" aria-hidden="true" />
          بازگشت به فهرست دوره‌ها
        </Link>
        <h1 className="flex flex-wrap items-center gap-2 text-xl font-extrabold text-slate-900 sm:text-2xl">
          <CalendarCheck className="size-6 shrink-0 text-violet-500" />
          حضور و غیاب دوره
        </h1>
        <p className="break-words text-sm font-semibold text-slate-600">{course.title}</p>
      </header>

      <Card className="p-4">
        <form
          action={`${BASE_PATH}/course/${courseId}`}
          className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,220px)_auto]"
        >
          <NativeSelect
            name="groupId"
            defaultValue={selectedGroupId ?? ""}
            className="min-h-10"
            aria-label="فیلتر گروه"
          >
            <option value="">همه گروه‌ها</option>
            {course.groups.map((group) => (
              <option key={group.id} value={group.id}>
                {group.code}{group.isActive ? "" : " (غیرفعال)"}
              </option>
            ))}
          </NativeSelect>
          <input type="hidden" name="status" value={sessionStatus === "all" ? "" : sessionStatus} />
          <input type="hidden" name="q" value={q} />
          <input type="hidden" name="rstatus" value={recordStatus ?? ""} />
          <input type="hidden" name="aq" value={aq} />
          <div className="flex items-center gap-2">
            <Button type="submit" variant="outline" className="min-h-10 flex-1">
              اعمال فیلتر گروه
            </Button>
            <Button asChild variant="ghost" size="sm" className="min-h-10">
              <Link href={`${BASE_PATH}/course/${courseId}`}>حذف</Link>
            </Button>
          </div>
        </form>
        {selectedGroupId ? (
          <p className="mt-2 text-[11px] text-slate-500">
            گروه انتخاب‌شده: {course.groups.find((g) => g.id === selectedGroupId)?.code}
          </p>
        ) : (
          <p className="mt-2 text-[11px] text-slate-500">
            همه گروه‌های دوره نمایش داده می‌شوند.
          </p>
        )}
      </Card>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {(["PRESENT", "ABSENT", "LATE", "EXCUSED", "UNRECORDED"] as const).map((status) => (
          <div key={status} className="rounded-xl border border-border bg-card px-4 py-3 shadow-soft">
            <p className="text-xs font-semibold text-slate-500">
              {ATTENDANCE_STATUS_LABELS[status]}
            </p>
            <p className="mt-1 text-xl font-extrabold tabular-nums text-slate-900">
              {faNumber(counts[status] ?? 0)}
            </p>
          </div>
        ))}
      </section>

      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2 text-sm">
            <History className="size-4 text-violet-500" />
            جلسات این دوره
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold tabular-nums text-slate-600">
              {faNumber(sessions.total)} جلسه
            </span>
          </CardTitle>
          <form
            action={`${BASE_PATH}/course/${courseId}`}
            className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-[220px_auto]"
          >
            <input type="hidden" name="groupId" value={selectedGroupId ?? ""} />
            <NativeSelect name="status" defaultValue={sessionStatus} className="min-h-10">
              <option value="all">همه وضعیت‌ها</option>
              <option value="SCHEDULED">شروع‌نشده</option>
              <option value="ACTIVE">در حال برگزاری</option>
              <option value="COMPLETED">پایان‌یافته</option>
            </NativeSelect>
            <div className="flex items-center gap-2">
              <Button type="submit" variant="outline" className="min-h-10 flex-1">
                اعمال فیلتر
              </Button>
              <Button asChild variant="ghost" size="sm" className="min-h-10">
                <Link href={`${BASE_PATH}/course/${courseId}`}>حذف</Link>
              </Button>
            </div>
          </form>
        </CardHeader>
        <CardContent className="p-0">
          {sessions.items.length === 0 ? (
            <div className="p-5">
              <EmptyState
                icon={CalendarCheck}
                title="جلسه‌ای برای نمایش وجود ندارد"
                description="برای این دوره هنوز جلسه‌ای ساخته نشده یا با فیلتر فعلی جلسه‌ای پیدا نشد."
              />
            </div>
          ) : (
            <ul className="divide-y divide-border/70">
              {sessions.items.map((session) => (
                <li key={session.sessionId}>
                  <Link
                    href={`${BASE_PATH}/${session.sessionId}`}
                    className="group flex min-w-0 items-start gap-3 px-4 py-3 transition-colors hover:bg-violet-50/40 sm:px-5"
                  >
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-sm font-extrabold text-violet-600">
                      {faNumber(session.sortOrder + 1)}
                    </span>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="break-words text-sm font-bold text-slate-800">
                          {session.title}
                        </p>
                        <AttendanceSessionStatusBadge status={session.status} />
                      </div>
                      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
                        <span>
                          شروع:{" "}
                          {session.startedAt ? formatJalaliDateTime(session.startedAt) : "—"}
                        </span>
                        <span>
                          پایان: {session.endedAt ? formatJalaliDateTime(session.endedAt) : "—"}
                        </span>
                        {session.endMode ? (
                          <span>
                            نوع پایان:{" "}
                            {ATTENDANCE_END_MODE_LABELS[session.endMode] ?? session.endMode}
                          </span>
                        ) : null}
                        <span>{faNumber(session.records)} ردیف وضعیت</span>
                      </p>
                    </div>
                    <ChevronLeft className="mt-1 size-5 shrink-0 text-slate-300 transition-all group-hover:-translate-x-1 group-hover:text-violet-500" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <ServerPagination
            basePath={`${BASE_PATH}/course/${courseId}`}
            params={{
              status: sessionStatus === "all" ? "" : sessionStatus,
              groupId: selectedGroupId ? String(selectedGroupId) : "",
            }}
            page={sessions.page}
            totalPages={sessions.totalPages}
            total={sessions.total}
            pageSize={ATTENDANCE_LIST_PAGE_SIZE}
            itemLabel="جلسه"
            ariaLabel="صفحه‌بندی جلسات دوره"
          />
        </CardContent>
      </Card>

      <Card className="p-4">
        <form
          action={`${BASE_PATH}/course/${courseId}`}
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4"
        >
          <input type="hidden" name="groupId" value={selectedGroupId ?? ""} />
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
          <input type="hidden" name="status" value={sessionStatus === "all" ? "" : sessionStatus} />
          <div className="flex items-center gap-2 sm:col-span-2 xl:col-span-2">
            <Button type="submit" variant="outline" className="min-h-10 flex-1">
              <Search />
              جست‌وجوی سوابق
            </Button>
            <Button asChild variant="ghost" size="sm" className="min-h-10">
              <Link href={`${BASE_PATH}/course/${courseId}`}>حذف</Link>
            </Button>
          </div>
        </form>
      </Card>

      {showRecords && records ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex flex-wrap items-center gap-2 text-sm">
              <UserSearch className="size-4 text-violet-500" />
              سوابق هنرجویان
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold tabular-nums text-slate-600">
                {faNumber(records.total)} رکورد
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {records.items.length === 0 ? (
              <p className="px-5 py-8 text-center text-xs text-slate-400">
                سابقه‌ای مطابق فیلتر پیدا نشد.
              </p>
            ) : (
              <>
                <div className="hidden md:block">
                  <ul className="divide-y divide-border/70">
                    {records.items.map((record) => (
                      <li
                        key={record.id}
                        className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3"
                      >
                        <span className="min-w-0 flex-1 break-words text-sm font-semibold text-slate-800">
                          {record.studentName}
                        </span>
                        <span className="text-xs text-slate-500">
                          جلسه {faNumber(record.sessionOrder + 1)} — {record.sessionTitle}
                        </span>
                        <AttendanceStatusBadge status={record.status} />
                        <span className="text-[11px] text-slate-400">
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
                        <p className="min-w-0 break-words text-sm font-bold text-slate-800">
                          {record.studentName}
                        </p>
                        <AttendanceStatusBadge status={record.status} />
                      </div>
                      <p className="break-words text-[11px] text-slate-500">
                        جلسه {faNumber(record.sessionOrder + 1)} — {record.sessionTitle}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        ثبت: {record.recordedAt ? formatJalaliDateTime(record.recordedAt) : "—"}
                      </p>
                    </li>
                  ))}
                </ul>
              </>
            )}
            <ServerPagination
              basePath={`${BASE_PATH}/course/${courseId}`}
              params={{
                q,
                rstatus: recordStatus ?? "",
                status: sessionStatus === "all" ? "" : sessionStatus,
                groupId: selectedGroupId ? String(selectedGroupId) : "",
              }}
              page={records.page}
              totalPages={records.totalPages}
              total={records.total}
              pageSize={ATTENDANCE_LIST_PAGE_SIZE}
              pageParam="rpage"
              itemLabel="رکورد"
              ariaLabel="صفحه‌بندی سوابق هنرجویان"
            />
          </CardContent>
        </Card>
      ) : null}

      <p className="flex items-start gap-2 rounded-xl border border-border bg-card px-4 py-3 text-[11px] leading-relaxed text-slate-500">
        <Users className="mt-0.5 size-4 shrink-0 text-slate-400" aria-hidden="true" />
        برای مشاهده فهرست هنرجویان، QR زنده و ثبت وضعیت، وارد صفحه هر جلسه شوید. اطلاعات هنرجویان
        فقط همان‌جا بارگذاری می‌شود.
      </p>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">مدت پیش‌فرض جلسه</CardTitle>
        </CardHeader>
        <CardContent>
          <DefaultDurationForm defaultMinutes={defaultDuration} />
          <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
            اگر مدرس هنگام شروع جلسه مدت اختصاصی تعیین نکند، این مقدار استفاده می‌شود. پس از پایان
            مدت، جلسه به‌صورت خودکار و سرورمحور بسته می‌شود.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2 text-sm">
            <History className="size-4 text-violet-500" />
            سابقه تغییرات این دوره (Audit Log)
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold tabular-nums text-slate-600">
              {faNumber(auditLog.total)} رکورد
            </span>
          </CardTitle>
          <p className="text-[11px] leading-relaxed text-slate-400">
            فقط سابقه تغییرات این دوره است؛ حذف رکورد هیچ اثری روی وضعیت حضور هنرجویان و جلسات
            ندارد.
          </p>
          <form
            action={`${BASE_PATH}/course/${courseId}`}
            className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_auto]"
          >
            <input type="hidden" name="groupId" value={selectedGroupId ?? ""} />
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
                <Link href={`${BASE_PATH}/course/${courseId}`}>حذف</Link>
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
            basePath={`${BASE_PATH}/course/${courseId}`}
            filters={{ aq }}
          />
        </CardContent>
      </Card>
    </div>
  );
}
