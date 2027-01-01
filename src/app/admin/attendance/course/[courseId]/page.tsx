import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  ArrowRight,
  CalendarCheck,
  ChevronLeft,
  Layers,
  ListOrdered,
  Settings2,
  Users,
} from "lucide-react";
import { requireAdmin } from "@/lib/guards";
import { sweepExpiredSessions } from "@/lib/attendance";
import { parsePositiveInt } from "@/lib/group-sessions-types";
import {
  ATTENDANCE_GROUP_PAGE_SIZE,
  getAttendanceCourse,
  getAttendanceCourseGroup,
  listCourseAttendanceGroups,
} from "@/lib/attendance-groups";
import { parseServerPage } from "@/lib/pagination";
import { EmptyState } from "@/components/shared/empty-state";
import { ServerPagination } from "@/components/shared/server-pagination";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { faNumber } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "گروه‌های حضور و غیاب" };

const BASE_PATH = "/admin/attendance";

/**
 * انتخاب گروه — گام دوم مسیر «ادمین ← حضور و غیاب ← انتخاب دوره»
 *
 * - فقط گروه‌های متعلق به همین دوره با صفحه‌بندی سمت سرور نمایش داده می‌شوند.
 * - هر کارت نام گروه، تعداد هنرجویان و تعداد جلسات همان گروه را نشان می‌دهد.
 * - با کلیک روی گروه، جلسات همان گروه در مسیر
 *   `/admin/attendance/course/[courseId]/group/[groupId]` باز می‌شوند.
 * - هیچ جلسه یا هنرجویی در این مرحله خوانده نمی‌شود.
 */
export default async function AdminAttendanceCoursePage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<{ page?: string; groupId?: string }>;
}) {
  await requireAdmin();
  await sweepExpiredSessions();

  const { courseId: rawCourseId } = await params;
  const courseId = parsePositiveInt(rawCourseId);
  if (!courseId) notFound();

  const course = await getAttendanceCourse(courseId);
  if (!course) notFound();

  const query = await searchParams;

  // سازگاری با لینک‌های قدیمی «فیلتر گروه»: اگر گروه متعلق به همین دوره بود،
  // به صفحه جلسات همان گروه هدایت می‌شود.
  const legacyGroupId = parsePositiveInt(query.groupId);
  if (legacyGroupId) {
    const legacyGroup = await getAttendanceCourseGroup({ courseId, groupId: legacyGroupId });
    if (legacyGroup) {
      redirect(`${BASE_PATH}/course/${courseId}/group/${legacyGroup.id}`);
    }
  }

  const groupList = await listCourseAttendanceGroups({
    courseId,
    page: parseServerPage(query.page),
  });

  return (
    <div className="admin-page admin-attendance">
      <nav className="panel-crumbs" aria-label="مسیر صفحه">
        <Link href={BASE_PATH}>
          <ArrowRight aria-hidden="true" />
          حضور و غیاب
        </Link>
        <span aria-current="page">
          <ChevronLeft aria-hidden="true" />
          {course.title}
        </span>
      </nav>

      <header className="admin-heading admin-heading-row">
        <div className="min-w-0 space-y-1">
          <h1>
            <CalendarCheck aria-hidden="true" />
            حضور و غیاب دوره
          </h1>
          <p className="break-words text-sm font-semibold text-secondary-foreground">
            {course.title}
          </p>
          <p className="text-xs text-muted-foreground">
            ابتدا گروه را انتخاب کنید؛ سپس جلسات همان گروه نمایش داده می‌شود.
          </p>
        </div>
        <Button asChild variant="outline" className="w-full sm:w-auto">
          <Link href={`${BASE_PATH}/course/${courseId}/settings`}>
            <Settings2 />
            سوابق دوره
          </Link>
        </Button>
      </header>

      <section aria-labelledby="attendance-groups-title" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            id="attendance-groups-title"
            className="flex items-center gap-2 text-base font-bold text-foreground"
          >
            <Layers className="size-5 text-primary" aria-hidden="true" />
            گروه‌های دوره
          </h2>
          {groupList.total > 0 ? (
            <span className="rounded-full bg-surface-inset px-2.5 py-1 text-[11px] font-bold tabular-nums text-secondary-foreground">
              {faNumber(groupList.total)} گروه
            </span>
          ) : null}
        </div>

        {groupList.total === 0 ? (
          <EmptyState
            icon={Layers}
            title="این دوره هنوز گروهی ندارد"
            description="برای مدیریت حضور و غیاب، ابتدا از صفحه دوره یک گروه (ترم) بسازید."
            action={
              <Button asChild variant="gradient" size="sm">
                <Link href={`/admin/courses/${courseId}`}>مدیریت گروه‌های دوره</Link>
              </Button>
            }
          />
        ) : groupList.items.length === 0 ? (
          <EmptyState
            icon={Layers}
            title="گروهی در این صفحه وجود ندارد"
            description="به صفحه قبل از گروه‌ها برگردید."
            action={
              <Button asChild variant="outline" size="sm">
                <Link href={`${BASE_PATH}/course/${courseId}`}>صفحه اول گروه‌ها</Link>
              </Button>
            }
          />
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {groupList.items.map((group) => (
              <li key={group.id} className="min-w-0">
                <Link
                  href={`${BASE_PATH}/course/${courseId}/group/${group.id}`}
                  className="group/card block h-full min-w-0 rounded-2xl"
                >
                  <Card
                    interactive
                    className="flex h-full min-w-0 flex-col gap-4 p-4 transition-colors group-hover/card:border-primary/40 group-hover/card:bg-accent/40"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          className="icon-tile size-11 shrink-0 bg-accent text-primary"
                          aria-hidden="true"
                        >
                          <Layers className="size-5" />
                        </span>
                        <h3 className="break-words text-base font-extrabold text-foreground">
                          گروه <bdi>{group.code}</bdi>
                        </h3>
                      </div>
                      {!group.isActive ? <Badge variant="outline">غیرفعال</Badge> : null}
                    </div>

                    <dl className="grid grid-cols-2 gap-2">
                      <div className="flex min-w-0 items-center gap-2 rounded-xl bg-surface-inset px-3 py-2">
                        <Users className="size-4 shrink-0 text-primary" aria-hidden="true" />
                        <div className="min-w-0">
                          <dt className="truncate text-[10px] font-medium text-muted-foreground">
                            هنرجویان
                          </dt>
                          <dd className="text-sm font-extrabold tabular-nums text-foreground">
                            {faNumber(group.studentCount)}
                          </dd>
                        </div>
                      </div>
                      <div className="flex min-w-0 items-center gap-2 rounded-xl bg-surface-inset px-3 py-2">
                        <ListOrdered
                          className="size-4 shrink-0 text-primary"
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <dt className="truncate text-[10px] font-medium text-muted-foreground">
                            جلسات
                          </dt>
                          <dd className="text-sm font-extrabold tabular-nums text-foreground">
                            {faNumber(group.sessionCount)}
                          </dd>
                        </div>
                      </div>
                    </dl>

                    <SessionProgress id={group.id} total={group.totalSessions} completed={group.completedSessions} />

                    <div className="mt-auto flex items-center justify-between border-t border-border/70 pt-3 text-xs font-bold text-primary">
                      <span>مشاهده جلسات</span>
                      <ChevronLeft
                        className="size-4 transition-transform group-hover/card:-translate-x-1"
                        aria-hidden="true"
                      />
                    </div>
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
        )}

        {groupList.totalPages > 1 ? (
          <Card className="overflow-hidden">
            <ServerPagination
              basePath={`${BASE_PATH}/course/${courseId}`}
              params={{}}
              page={groupList.page}
              totalPages={groupList.totalPages}
              total={groupList.total}
              pageSize={ATTENDANCE_GROUP_PAGE_SIZE}
              itemLabel="گروه"
              ariaLabel="صفحه‌بندی گروه‌های دوره"
            />
          </Card>
        ) : null}
      </section>
    </div>
  );
}

function SessionProgress({ id, total, completed }: {
  id: number;
  total: number | null;
  completed: number;
}) {
  const remaining = total === null ? null : Math.max(0, total - completed);
  const extra = total === null ? 0 : Math.max(0, completed - total);

  // Repeat a single SVG tile instead of allocating a DOM node for every session.
  const columns = 12;
  const step = 18;
  const width = columns * step;
  const height = Math.ceil((total ?? 0) / columns) * step;
  function tiles(count: number, done: boolean) {
    const pattern = `sessions-${id}-${done ? "done" : "open"}`;
    const fullHeight = Math.floor(count / columns) * step;
    const tail = (count % columns) * step;
    return (
      <g className={done ? "text-primary" : "text-muted-foreground"}>
        <defs>
          <pattern id={pattern} patternUnits="userSpaceOnUse" width={step} height={step}>
            <rect x="3" y="3" width="12" height="12" rx="2.5" stroke="currentColor"
              strokeWidth="1.4" fill="currentColor" fillOpacity={done ? 0.2 : 0.04} />
            {done && <path d="M4.5 13.5L13.5 4.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />}
          </pattern>
        </defs>
        <rect width={width} height={fullHeight} fill={`url(#${pattern})`} />
        <rect x={width - tail} y={fullHeight} width={tail} height={step} fill={`url(#${pattern})`} />
      </g>
    );
  }

  return (
    <div className="min-w-0 space-y-2 text-xs font-semibold tabular-nums">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-primary">{faNumber(completed)} برگزارشده</span>
        {remaining !== null && <span>{faNumber(remaining)} باقی‌مانده</span>}
      </div>
      {total === null ? (
        <p className="text-muted-foreground">تعداد جلسات تعیین نشده</p>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="max-h-36 max-w-full overflow-y-auto">
            <svg aria-hidden="true" width={width} height={height} viewBox={`0 0 ${width} ${height}`}
              className="block h-auto max-w-full">
              {tiles(total, false)}
              {tiles(Math.min(total, completed), true)}
            </svg>
          </div>
          <span className="text-muted-foreground">{faNumber(total)} جلسه در برنامه</span>
        </div>
      )}
      {extra > 0 && (
        <span className="inline-block rounded-lg bg-amber-500/10 px-2 py-1 text-amber-800 dark:text-amber-300">
          {faNumber(extra)} جلسه اضافه‌برنامه
        </span>
      )}
    </div>
  );
}
