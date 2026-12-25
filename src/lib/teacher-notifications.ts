/**
 * صندوق اعلان‌های شخصی مدرس — صفحه‌بندی سمت سرور
 *
 * فقط اعلان‌های صفحه جاری از دیتابیس خوانده می‌شوند و شمارش کل با count
 * انجام می‌شود؛ هیچ رکوردی در حافظه صفحه‌بندی نمی‌شود.
 */
import { db } from "@/lib/db";
import { clampServerPage, serverTotalPages } from "@/lib/pagination";

export const TEACHER_NOTIFICATION_PAGE_SIZE = 10;

export interface TeacherNotificationRow {
  id: number;
  type: string;
  title: string;
  body: string;
  href: string | null;
  isRead: boolean;
  createdAt: Date;
}

export async function listTeacherNotifications(input: {
  teacherId: number;
  page?: number;
}): Promise<{
  items: TeacherNotificationRow[];
  total: number;
  unread: number;
  totalPages: number;
  page: number;
  pageSize: number;
}> {
  const where = { userId: input.teacherId };
  const [total, unread] = await Promise.all([
    db.notification.count({ where }),
    db.notification.count({ where: { userId: input.teacherId, isRead: false } }),
  ]);
  const totalPages = serverTotalPages(total, TEACHER_NOTIFICATION_PAGE_SIZE);
  const page = clampServerPage(input.page ?? 1, totalPages);

  const items =
    total === 0
      ? []
      : await db.notification.findMany({
          where,
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          skip: (page - 1) * TEACHER_NOTIFICATION_PAGE_SIZE,
          take: TEACHER_NOTIFICATION_PAGE_SIZE,
          select: {
            id: true,
            type: true,
            title: true,
            body: true,
            href: true,
            isRead: true,
            createdAt: true,
          },
        });

  return {
    items,
    total,
    unread,
    totalPages,
    page,
    pageSize: TEACHER_NOTIFICATION_PAGE_SIZE,
  };
}
