import type { Metadata } from "next";
import Link from "next/link";
import { LifeBuoy, Search } from "lucide-react";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/guards";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/inputs";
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
import { MANAGEMENT_RECIPIENT_LABEL } from "@/lib/validation";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "پیام‌های پشتیبانی" };

type Filter = "all" | "OPEN" | "ANSWERED" | "CLOSED";

const FILTER_TABS: { key: Filter; label: string }[] = [
  { key: "all", label: "همه" },
  { key: "OPEN", label: "باز" },
  { key: "ANSWERED", label: "پاسخ داده شده" },
  { key: "CLOSED", label: "بسته شده" },
];

export default async function AdminTicketsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; courseId?: string; teacherId?: string; q?: string; page?: string }>;
}) {
  const admin = await requireAdmin();
  const { status, courseId: courseParam, teacherId: teacherParam, q, page: pageParam } =
    await searchParams;

  const filter: Filter =
    status === "OPEN" || status === "ANSWERED" || status === "CLOSED" ? (status as Filter) : "all";
  const courseId = Number(courseParam);
  const courseFilter = Number.isInteger(courseId) && courseId > 0 ? courseId : null;
  const teacherId = Number(teacherParam);
  const teacherFilter = Number.isInteger(teacherId) && teacherId > 0 ? teacherId : null;
  const query = (q ?? "").trim();

  // نظارت کامل ادمین: همه تیکت‌ها با فیلتر هنرجو/دوره/مدرس/وضعیت،
  // به‌جز پیام‌هایی که خود ادمین از صندوق خودش حذف کرده است
  const where = {
    ...inboxVisibilityFilter(admin.id),
    ...(filter === "all" ? {} : { status: filter }),
    ...(courseFilter ? { courseId: courseFilter } : {}),
    ...(teacherFilter ? { teacherId: teacherFilter } : {}),
    ...(query
      ? { student: { OR: [{ fullName: { contains: query } }, { username: { contains: query } }] } }
      : {}),
  };

  const [total, counts, courses, teachers] = await Promise.all([
    db.ticket.count({ where }),
    db.ticket.groupBy({
      by: ["status"],
      where: inboxVisibilityFilter(admin.id),
      _count: { _all: true },
    }),
    db.course.findMany({ orderBy: { createdAt: "desc" }, select: { id: true, title: true } }),
    db.user.findMany({
      where: { role: "TEACHER" },
      orderBy: { fullName: "asc" },
      select: { id: true, fullName: true },
    }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / TICKETS_PAGE_SIZE));
  const page = clampPage(parsePageParam(pageParam), totalPages);

  const tickets = await db.ticket.findMany({
    where,
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * TICKETS_PAGE_SIZE,
    take: TICKETS_PAGE_SIZE,
    include: {
      student: { select: { fullName: true, username: true, isActive: true } },
      course: { select: { title: true } },
      teacher: { select: { fullName: true, role: true } },
      _count: { select: { messages: true } },
    },
  });

  const items: TicketInboxItem[] = tickets.map((ticket) => ({
    id: ticket.id,
    href: `/admin/tickets/${ticket.id}`,
    subject: ticket.subject,
    status: ticket.status,
    courseTitle: ticket.course?.title ?? null,
    personName: ticket.student.fullName,
    teacherName: ticket.teacher
      ? ticket.teacher.role === "ADMIN"
        ? MANAGEMENT_RECIPIENT_LABEL
        : ticket.teacher.fullName
      : null,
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

  const filterQuery = filterQueryWithoutPage({
    status: filter === "all" ? null : filter,
    courseId: courseFilter,
    teacherId: teacherFilter,
    q: query || null,
  });

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-extrabold text-foreground">پیام‌های پشتیبانی</h1>
        <p className="text-sm text-muted-foreground">
          نظارت کامل بر تمام پیام‌های سامانه و مکاتبات هنرجویان و مدرس‌ها
        </p>
      </header>

      {/* صافی وضعیت */}
      <div className="flex flex-wrap items-center gap-2">
        {FILTER_TABS.map((tab) => {
          const params = new URLSearchParams();
          if (tab.key !== "all") params.set("status", tab.key);
          if (courseFilter) params.set("courseId", String(courseFilter));
          if (teacherFilter) params.set("teacherId", String(teacherFilter));
          if (query) params.set("q", query);
          const qs = params.toString();
          return (
            <Link
              key={tab.key}
              href={`/admin/tickets${qs ? `?${qs}` : ""}`}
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

      {/* فیلترهای دوره/مدرس/هنرجو */}
      <form method="get" action="/admin/tickets" className="flex flex-wrap items-end gap-3">
        {filter !== "all" ? <input type="hidden" name="status" value={filter} /> : null}
        <div className="w-full sm:w-48">
          <label htmlFor="filter-course" className="mb-1.5 block text-xs font-bold text-muted-foreground">
            دوره
          </label>
          <NativeSelect id="filter-course" name="courseId" defaultValue={courseFilter ?? ""}>
            <option value="">همه دوره‌ها</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="w-full sm:w-44">
          <label htmlFor="filter-teacher" className="mb-1.5 block text-xs font-bold text-muted-foreground">
            مدرس
          </label>
          <NativeSelect id="filter-teacher" name="teacherId" defaultValue={teacherFilter ?? ""}>
            <option value="">همه مدرس‌ها</option>
            {teachers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.fullName}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="w-full flex-1 sm:min-w-52">
          <label htmlFor="filter-q" className="mb-1.5 block text-xs font-bold text-muted-foreground">
            هنرجو (نام یا نام کاربری)
          </label>
          <div className="relative">
            <Search className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="filter-q"
              name="q"
              defaultValue={query}
              placeholder="جست‌وجوی هنرجو…"
              className="ps-9"
            />
          </div>
        </div>
        <Button type="submit" variant="outline">
          اعمال فیلتر
        </Button>
      </form>

      {total === 0 ? (
        <EmptyState
          icon={LifeBuoy}
          title="پیامی با این فیلترها یافت نشد"
          description="فیلترها را تغییر دهید یا صافی وضعیت را روی «همه» بگذارید."
        />
      ) : (
        <>
          <TicketInboxList
            items={items}
            view="admin"
            basePath="/admin/tickets"
            filterQuery={filterQuery}
            page={page}
            pageSize={TICKETS_PAGE_SIZE}
            total={total}
          />
          <TicketPagination
            basePath="/admin/tickets"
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
