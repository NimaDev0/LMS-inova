import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowRight,
  CalendarCheck,
  ChevronLeft,
  History,
  ListOrdered,
  Users,
} from "lucide-react";
import { requireAdmin } from "@/lib/guards";
import { sweepExpiredSessions } from "@/lib/attendance";
import { parsePositiveInt } from "@/lib/group-sessions-types";
import {
  getAttendanceCourse,
  getAttendanceCourseGroup,
} from "@/lib/attendance-groups";
import {
  ATTENDANCE_LIST_PAGE_SIZE,
  listCourseSessions,
  parseSessionStatusFilter,
  type AttendanceSessionStatusFilter,
} from "@/lib/attendance-overview";
import { parseServerPage, serverPageHref } from "@/lib/pagination";
import { AttendanceSessionStatusBadge } from "@/components/attendance/status-badge";
import { EmptyState } from "@/components/shared/empty-state";
import { ServerPagination } from "@/components/shared/server-pagination";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn, faNumber, formatJalaliDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "جلسات گروه" };

const BASE_PATH = "/admin/attendance";

const STATUS_FILTERS: { value: AttendanceSessionStatusFilter; label: string }[] = [
  { value: "all", label: "همه" },
  { value: "SCHEDULED", label: "شروع‌نشده" },
  { value: "ACTIVE", label: "در حال برگزاری" },
  { value: "COMPLETED", label: "پایان‌یافته" },
];

/**
 * جلسات یک گروه — گام سوم مسیر «دوره ← گروه ← جلسات»
 *
 * - ارتباط گروه با دوره در سرور بررسی می‌شود؛ گروه دوره دیگر یا دوره نامعتبر
 *   «پیدا نشد» برمی‌گرداند (۴۰۴).
 * - فقط جلسات همین دوره و همین گروه خوانده می‌شوند؛ صفحه‌بندی و فیلتر وضعیت
 *   سمت سرور است.
 * - هر جلسه مستقیم به `/admin/attendance/[sessionId]` لینک می‌شود.
 */
export default async function AdminAttendanceGroupPage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string; groupId: string }>;
  searchParams: Promise<{ page?: string; status?: string }>;
}) {
  await requireAdmin();
  await sweepExpiredSessions();

  const { courseId: rawCourseId, groupId: rawGroupId } = await params;
  const courseId = parsePositiveInt(rawCourseId);
  const groupId = parsePositiveInt(rawGroupId);
  if (!courseId || !groupId) notFound();

  const [course, group] = await Promise.all([
    getAttendanceCourse(courseId),
    getAttendanceCourseGroup({ courseId, groupId }),
  ]);
  if (!course || !group) notFound();

  const query = await searchParams;
  const sessionStatus = parseSessionStatusFilter(query.status);
  const sessions = await listCourseSessions({
    courseId,
    groupIds: [group.id],
    status: sessionStatus,
    page: parseServerPage(query.page),
  });

  const basePath = `${BASE_PATH}/course/${courseId}/group/${group.id}`;
  const statusQuery = sessionStatus === "all" ? "" : sessionStatus;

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
          گروه {group.code}
        </span>
      </nav>

      <header className="admin-heading admin-heading-row">
        <div className="min-w-0 space-y-1">
          <h1>
            <CalendarCheck aria-hidden="true" />
            جلسات گروه <bdi>{group.code}</bdi>
          </h1>
          <p className="break-words text-sm font-semibold text-secondary-foreground">
            {course.title}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-inset px-3 py-1 text-secondary-foreground">
            <Users className="size-3.5 text-primary" aria-hidden="true" />
            {faNumber(group.studentCount)} هنرجو
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-inset px-3 py-1 text-secondary-foreground">
            <ListOrdered className="size-3.5 text-primary" aria-hidden="true" />
            {faNumber(group.sessionCount)} جلسه
          </span>
          {!group.isActive ? <Badge variant="outline">غیرفعال</Badge> : null}
        </div>
      </header>

      <Card className="overflow-hidden">
        <CardHeader className="gap-3">
          <CardTitle className="flex flex-wrap items-center gap-2 text-sm">
            <History className="size-4 text-primary" aria-hidden="true" />
            جلسات این گروه
            <span className="rounded-full bg-surface-inset px-2 py-0.5 text-[10px] font-bold tabular-nums text-secondary-foreground">
              {faNumber(sessions.total)} جلسه
            </span>
          </CardTitle>

          {group.sessionCount > 0 ? (
            <nav aria-label="فیلتر وضعیت جلسات" className="flex flex-wrap gap-2">
              {STATUS_FILTERS.map((option) => {
                const active = sessionStatus === option.value;
                return (
                  <Link
                    key={option.value}
                    href={serverPageHref(
                      basePath,
                      { status: option.value === "all" ? "" : option.value },
                      1
                    )}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "inline-flex min-h-9 items-center rounded-full border px-3 text-xs font-bold transition-colors",
                      active
                        ? "border-transparent bg-primary text-primary-foreground"
                        : "border-border bg-card text-secondary-foreground hover:border-primary/40 hover:bg-accent hover:text-primary"
                    )}
                  >
                    {option.label}
                  </Link>
                );
              })}
            </nav>
          ) : null}
        </CardHeader>

        <CardContent className="p-0">
          {sessions.items.length === 0 ? (
            <div className="p-5">
              {group.sessionCount === 0 ? (
                <EmptyState
                  icon={CalendarCheck}
                  title="این گروه هنوز جلسه‌ای ندارد"
                  description="برای ثبت حضور و غیاب، ابتدا برای این گروه جلسه بسازید."
                  action={
                    <Button asChild variant="gradient" size="sm">
                      <Link href={`/admin/courses/${courseId}/sessions?group=${group.id}`}>
                        مدیریت جلسات گروه
                      </Link>
                    </Button>
                  }
                />
              ) : (
                <EmptyState
                  icon={CalendarCheck}
                  title="جلسه‌ای با این وضعیت پیدا نشد"
                  description="فیلتر وضعیت را تغییر دهید تا جلسات این گروه نمایش داده شوند."
                  action={
                    <Button asChild variant="outline" size="sm">
                      <Link href={basePath}>نمایش همه جلسات</Link>
                    </Button>
                  }
                />
              )}
            </div>
          ) : (
            <ul className="divide-y divide-border/70">
              {sessions.items.map((session) => (
                <li key={session.sessionId}>
                  <Link
                    href={`${BASE_PATH}/${session.sessionId}`}
                    className="group flex min-w-0 items-center gap-3 px-4 py-3.5 transition-colors hover:bg-accent/60 focus-visible:-outline-offset-2 sm:px-5"
                  >
                    <span
                      className="icon-tile size-10 shrink-0 bg-accent text-sm font-extrabold text-primary"
                      aria-hidden="true"
                    >
                      {faNumber(session.sortOrder + 1)}
                    </span>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="break-words text-sm font-bold text-foreground">
                          {session.title}
                        </p>
                        <AttendanceSessionStatusBadge status={session.status} />
                      </div>
                      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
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
                    <ChevronLeft
                      className="size-5 shrink-0 text-muted-foreground transition-all group-hover:-translate-x-1 group-hover:text-primary"
                      aria-hidden="true"
                    />
                  </Link>
                </li>
              ))}
            </ul>
          )}

          <ServerPagination
            basePath={basePath}
            params={{ status: statusQuery }}
            page={sessions.page}
            totalPages={sessions.totalPages}
            total={sessions.total}
            pageSize={ATTENDANCE_LIST_PAGE_SIZE}
            itemLabel="جلسه"
            ariaLabel="صفحه‌بندی جلسات گروه"
          />
        </CardContent>
      </Card>

      <p className="flex items-start gap-2 rounded-xl border border-border bg-card px-4 py-3 text-[11px] leading-relaxed text-muted-foreground">
        <Users className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        برای مشاهده فهرست هنرجویان، QR زنده و ثبت وضعیت، وارد صفحه هر جلسه شوید. اطلاعات هنرجویان
        فقط همان‌جا بارگذاری می‌شود.
      </p>
    </div>
  );
}
