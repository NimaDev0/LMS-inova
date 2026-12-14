import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, CalendarCheck, ChevronLeft, History, Users } from "lucide-react";
import { requireTeacher } from "@/lib/guards";
import { db } from "@/lib/db";
import { getTeacherCourseGroupIds } from "@/lib/course-groups";
import { sweepExpiredSessions } from "@/lib/attendance";
import { ATTENDANCE_STATUS_LABELS } from "@/lib/validation";
import { AttendanceSessionStatusBadge } from "@/components/attendance/status-badge";
import {
  ATTENDANCE_LIST_PAGE_SIZE,
  getCourseAttendanceCounts,
  listCourseSessions,
  parseSessionStatusFilter,
} from "@/lib/attendance-overview";
import { parseServerPage } from "@/lib/pagination";
import { EmptyState } from "@/components/shared/empty-state";
import { ServerPagination } from "@/components/shared/server-pagination";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/inputs";
import { faNumber, formatJalaliDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "حضور و غیاب دوره" };

const BASE_PATH = "/teacher/attendance";

/**
 * حضور و غیاب یک دوره در پنل مدرس
 *
 * - دسترسی فقط برای دوره‌های تخصیص‌یافته به همین مدرس (کنترل سرور، در غیر این
 *   صورت ۴۰۴).
 * - جلسات دوره (حداکثر ۱۰ مورد در هر صفحه) و اطلاعات حضور هر جلسه فقط با ورود
 *   به همین دوره بارگذاری می‌شوند؛ فهرست هنرجویان و QR همچنان در صفحه هر جلسه است.
 */
export default async function TeacherCourseAttendancePage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<{ page?: string; status?: string; groupId?: string }>;
}) {
  const teacher = await requireTeacher();
  await sweepExpiredSessions();

  const { courseId: rawCourseId } = await params;
  const courseId = Number(rawCourseId);
  if (!Number.isInteger(courseId) || courseId <= 0) notFound();

  // کنترل دسترسی سرور: فقط گروه‌های تخصیص‌یافته به این مدرس در همین دوره
  const allowedGroupIds = await getTeacherCourseGroupIds(teacher.id, courseId);
  if (allowedGroupIds.length === 0) notFound();

  const course = await db.course.findUnique({
    where: { id: courseId },
    select: {
      id: true,
      title: true,
      groups: {
        where: { id: { in: allowedGroupIds } },
        orderBy: [{ letter: "asc" }, { term: "asc" }],
        select: { id: true, code: true, isActive: true },
      },
    },
  });
  if (!course) notFound();

  const query = await searchParams;
  const sessionStatus = parseSessionStatusFilter(query.status);

  const selectedGroupIdRaw = Number(query.groupId);
  const selectedGroupId =
    Number.isInteger(selectedGroupIdRaw) &&
    selectedGroupIdRaw > 0 &&
    course.groups.some((group) => group.id === selectedGroupIdRaw)
      ? selectedGroupIdRaw
      : null;
  const groupIds = selectedGroupId ? [selectedGroupId] : allowedGroupIds;

  const [sessions, counts] = await Promise.all([
    listCourseSessions({
      courseId,
      groupIds,
      status: sessionStatus,
      page: parseServerPage(query.page),
    }),
    getCourseAttendanceCounts(courseId, groupIds),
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
        <p className="break-words text-sm font-semibold text-slate-600">
          {course.title}
          {selectedGroupId
            ? ` — گروه ${course.groups.find((group) => group.id === selectedGroupId)?.code ?? ""}`
            : course.groups.length > 0
              ? ` — گروه ${course.groups.map((group) => group.code).join("، ")}`
              : ""}
        </p>
      </header>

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
          <div className="flex items-center gap-2">
            <Button type="submit" variant="outline" className="min-h-10 flex-1">
              اعمال فیلتر گروه
            </Button>
            <Button asChild variant="ghost" size="sm" className="min-h-10">
              <Link href={`${BASE_PATH}/course/${courseId}`}>حذف</Link>
            </Button>
          </div>
        </form>
        <p className="mt-2 text-[11px] text-slate-500">
          {selectedGroupId
            ? `فقط جلسات گروه ${course.groups.find((group) => group.id === selectedGroupId)?.code} نمایش داده می‌شوند.`
            : "جلسات همه گروه‌های تخصیص‌یافته به شما نمایش داده می‌شوند."}
        </p>
      </Card>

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

      <p className="flex items-start gap-2 rounded-xl border border-border bg-card px-4 py-3 text-[11px] leading-relaxed text-slate-500">
        <Users className="mt-0.5 size-4 shrink-0 text-slate-400" aria-hidden="true" />
        برای مشاهده فهرست هنرجویان، QR زنده و ثبت وضعیت، وارد صفحه هر جلسه شوید.
      </p>
    </div>
  );
}
