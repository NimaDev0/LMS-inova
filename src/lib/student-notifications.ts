/**
 * صندوق اعلان‌های شخصی هنرجو — صفحه‌بندی سمت سرور
 *
 * فقط اعلان‌های صفحه جاری از دیتابیس خوانده می‌شوند و شمارش کل با groupBy
 * انجام می‌شود؛ هیچ رکوردی در حافظه صفحه‌بندی نمی‌شود.
 */
import { db } from "@/lib/db";
import { clampServerPage, serverTotalPages } from "@/lib/pagination";

export const STUDENT_NOTIFICATION_PAGE_SIZE = 6;

export interface StudentNotificationRow {
  id: number;
  type: string;
  title: string;
  body: string;
  href: string | null;
  isRead: boolean;
  createdAt: Date;
  /** برچسب «دوره - گروه» برای اعلان‌های گروهی */
  contextLabel: string | null;
}

export async function listStudentNotifications(input: {
  studentId: number;
  page?: number;
}): Promise<{
  items: StudentNotificationRow[];
  total: number;
  unread: number;
  totalPages: number;
  page: number;
  pageSize: number;
}> {
  const where = { userId: input.studentId };

  // شمارش کل و خوانده‌نشده‌ها در یک کوئری
  const counts = await db.notification.groupBy({
    by: ["isRead"],
    where,
    _count: { _all: true },
  });
  const total = counts.reduce((sum, row) => sum + row._count._all, 0);
  const unread = counts.find((row) => row.isRead === false)?._count._all ?? 0;

  const totalPages = serverTotalPages(total, STUDENT_NOTIFICATION_PAGE_SIZE);
  const page = clampServerPage(input.page ?? 1, totalPages);

  if (total === 0) {
    return {
      items: [],
      total,
      unread,
      totalPages,
      page,
      pageSize: STUDENT_NOTIFICATION_PAGE_SIZE,
    };
  }

  const items = await db.notification.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * STUDENT_NOTIFICATION_PAGE_SIZE,
    take: STUDENT_NOTIFICATION_PAGE_SIZE,
    select: {
      id: true,
      type: true,
      title: true,
      body: true,
      href: true,
      isRead: true,
      createdAt: true,
      groupId: true,
    },
  });

  // آپدیت ۲۶ — «دوره - گروه» فقط برای گروه‌های همین صفحه
  const groupIds = Array.from(
    new Set(
      items
        .map((item) => item.groupId)
        .filter((value): value is number => value !== null)
    )
  );
  const groups =
    groupIds.length > 0
      ? await db.courseGroup.findMany({
          where: { id: { in: groupIds } },
          select: { id: true, code: true, course: { select: { title: true } } },
        })
      : [];
  const groupLabelById = new Map(
    groups.map((group) => [group.id, `${group.course.title} - ${group.code}`])
  );

  return {
    items: items.map((item) => ({
      id: item.id,
      type: item.type,
      title: item.title,
      body: item.body,
      href: item.href,
      isRead: item.isRead,
      createdAt: item.createdAt,
      contextLabel: item.groupId ? groupLabelById.get(item.groupId) ?? null : null,
    })),
    total,
    unread,
    totalPages,
    page,
    pageSize: STUDENT_NOTIFICATION_PAGE_SIZE,
  };
}
