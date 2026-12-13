import type { Metadata } from "next";
import Link from "next/link";
import { LifeBuoy } from "lucide-react";
import { db } from "@/lib/db";
import { requireTeacher } from "@/lib/guards";
import { getTeacherGroupPairs, teacherTicketScopeWhere } from "@/lib/course-groups";
import { EmptyState } from "@/components/shared/empty-state";
import { TicketInboxList, type TicketInboxItem } from "@/components/tickets/inbox-list";
import { TicketPagination } from "@/components/tickets/pagination";
import {
  TICKETS_PAGE_SIZE,
  clampPage,
  filterQueryWithoutPage,
  inboxVisibilityFilter,
  parsePageParam,
} from "@/lib/ticket-inbox";
import { cn, faNumber, formatJalaliDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "پیام‌ها و پشتیبانی" };

type Filter = "all" | "OPEN" | "ANSWERED" | "CLOSED";

const FILTER_TABS: { key: Filter; label: string }[] = [
  { key: "all", label: "همه" },
  { key: "OPEN", label: "باز" },
  { key: "ANSWERED", label: "پاسخ داده شده" },
  { key: "CLOSED", label: "بسته شده" },
];

export default async function TeacherTicketsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; courseId?: string; page?: string }>;
}) {
  const teacher = await requireTeacher();
  const { status, courseId: courseParam, page: pageParam } = await searchParams;

  const filter: Filter =
    status === "OPEN" || status === "ANSWERED" || status === "CLOSED" ? (status as Filter) : "all";
  const courseId = Number(courseParam);
  const courseFilter = Number.isInteger(courseId) && courseId > 0 ? courseId : null;

  // فقط تیکت‌های هنرجویان گروه‌های همین مدرس و حذف‌نشده از صندوق خودش
  const scope = teacherTicketScopeWhere(teacher.id);
  const where = {
    ...scope,
    ...inboxVisibilityFilter(teacher.id),
    ...(filter === "all" ? {} : { status: filter }),
    ...(courseFilter ? { courseId: courseFilter } : {}),
  };

  const inboxWhere = { ...scope, ...inboxVisibilityFilter(teacher.id) };

  const [total, counts, groupPairs] = await Promise.all([
    db.ticket.count({ where }),
    db.ticket.groupBy({
      by: ["status"],
      where: inboxWhere,
      _count: { _all: true },
    }),
    getTeacherGroupPairs(teacher.id),
  ]);

  const myCourses = Array.from(
    new Map(groupPairs.map((pair) => [pair.courseId, pair.courseTitle])).entries()
  ).map(([id, title]) => ({ id, title }));

  const totalPages = Math.max(1, Math.ceil(total / TICKETS_PAGE_SIZE));
  const page = clampPage(parsePageParam(pageParam), totalPages);

  const tickets = await db.ticket.findMany({
    where,
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * TICKETS_PAGE_SIZE,
    take: TICKETS_PAGE_SIZE,
    include: {
      student: { select: { fullName: true, isActive: true } },
      course: { select: { id: true, title: true } },
      _count: { select: { messages: true } },
    },
  });

  const items: TicketInboxItem[] = tickets.map((ticket) => ({
    id: ticket.id,
    href: `/teacher/tickets/${ticket.id}`,
    subject: ticket.subject,
    status: ticket.status,
    courseTitle: ticket.course?.title ?? null,
    personName: ticket.student.fullName,
    teacherName: null,
    avatarInitial: ticket.student.fullName.trim().charAt(0) || "؟",
    messagesCount: ticket._count.messages,
    updatedLabel: formatJalaliDateTime(ticket.updatedAt),
  }));

  const countBy = (s: string) => counts.find((c) => c.status === s)?._count._all ?? 0;
  const totalInbox = counts.reduce((sum, c) => sum + c._count._all, 0);
  const countByFilter: Record<Filter, number> = {
    all: totalInbox,
    OPEN: countBy("OPEN"),
    ANSWERED: countBy("ANSWERED"),
    CLOSED: countBy("CLOSED"),
  };

  // فیلترهای فعال بدون شماره صفحه — برای صفحه‌بندی و حذف گروهی
  const filterQuery = filterQueryWithoutPage({
    status: filter === "all" ? null : filter,
    courseId: courseFilter,
  });

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-extrabold text-foreground">پیام‌ها و پشتیبانی</h1>
        <p className="text-sm text-muted-foreground">
          پرسش‌های هنرجویان دوره‌های شما — فقط پیام‌های اختصاص‌یافته به خودتان
        </p>
      </header>

      {/* صافی وضعیت */}
      <div className="flex flex-wrap items-center gap-2">
        {FILTER_TABS.map((tab) => {
          const params = new URLSearchParams();
          if (tab.key !== "all") params.set("status", tab.key);
          if (courseFilter) params.set("courseId", String(courseFilter));
          const qs = params.toString();
          return (
            <Link
              key={tab.key}
              href={`/teacher/tickets${qs ? `?${qs}` : ""}`}
              className={cn(
                "flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold transition-colors",
                filter === tab.key
                  ? "border-transparent bg-brand-gradient text-white shadow-sm"
                  : "border-border bg-card text-foreground/80 hover:bg-secondary/60"
              )}
            >
              {tab.label}
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 text-[11px] font-bold",
                  filter === tab.key ? "bg-white/20 text-white" : "bg-surface-inset text-muted-foreground"
                )}
              >
                {faNumber(countByFilter[tab.key])}
              </span>
            </Link>
          );
        })}
      </div>

      {/* صافی دوره */}
      {myCourses.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-xs font-bold text-muted-foreground">دوره:</span>
          <Link
            href={`/teacher/tickets${filter === "all" ? "" : `?status=${filter}`}`}
            className={cn(
              "rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors",
              !courseFilter
                ? "border-transparent bg-accent text-accent-foreground"
                : "border-border bg-card text-muted-foreground hover:bg-secondary/60"
            )}
          >
            همه دوره‌ها
          </Link>
          {myCourses.map((course) => {
            const params = new URLSearchParams();
            if (filter !== "all") params.set("status", filter);
            params.set("courseId", String(course.id));
            return (
              <Link
                key={course.id}
                href={`/teacher/tickets?${params.toString()}`}
                className={cn(
                  "max-w-full truncate rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors",
                  courseFilter === course.id
                    ? "border-transparent bg-accent text-accent-foreground"
                    : "border-border bg-card text-muted-foreground hover:bg-secondary/60"
                )}
              >
                {course.title}
              </Link>
            );
          })}
        </div>
      ) : null}

      {total === 0 ? (
        <EmptyState
          icon={LifeBuoy}
          title="پیامی در این دسته نیست"
          description="پیام‌های ارسالی هنرجویان دوره‌های شما این‌جا فهرست می‌شوند."
        />
      ) : (
        <>
          <TicketInboxList
            items={items}
            view="teacher"
            basePath="/teacher/tickets"
            filterQuery={filterQuery}
            page={page}
            pageSize={TICKETS_PAGE_SIZE}
            total={total}
          />
          <TicketPagination
            basePath="/teacher/tickets"
            filterQuery={filterQuery}
            page={page}
            totalPages={totalPages}
            total={total}
            pageSize={TICKETS_PAGE_SIZE}
          />
        </>
      )}
    </div>
  );
}
