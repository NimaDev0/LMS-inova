/**
 * آپدیت ۱۲ — شمارنده‌های پیام‌های هنرجو
 *
 * قبلاً هر درخواست داشبورد دو کوئری جدا روی Ticket اجرا می‌کرد
 * (یکی در Layout برای ANSWERED و یکی در صفحه برای OPEN). این تابع همان دو
 * شمارنده را با یک `groupBy` می‌خواند و نتیجه در همان درخواست مشترک است؛
 * در درخواست بعدی دوباره از دیتابیس خوانده می‌شود (بدون کش پایدار).
 */
import { cache } from "react";
import { db } from "@/lib/db";

export interface StudentTicketCounts {
  open: number;
  answered: number;
  closed: number;
  total: number;
}

export const getStudentTicketCounts = cache(
  async (studentId: number): Promise<StudentTicketCounts> => {
    // آپدیت ۱۴: پیام‌هایی که هنرجو از صندوق خودش حذف کرده در شمارنده‌ها حساب نمی‌شوند
    const groups = await db.ticket.groupBy({
      by: ["status"],
      where: { studentId, inboxDeletions: { none: { userId: studentId } } },
      _count: { _all: true },
    });

    const counts: StudentTicketCounts = { open: 0, answered: 0, closed: 0, total: 0 };
    for (const group of groups) {
      const count = group._count._all;
      counts.total += count;
      if (group.status === "OPEN") counts.open = count;
      else if (group.status === "ANSWERED") counts.answered = count;
      else if (group.status === "CLOSED") counts.closed = count;
    }
    return counts;
  }
);
