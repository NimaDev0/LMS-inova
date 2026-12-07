/**
 * کنترل دسترسی مشترک دوره‌ها و تیکت‌ها — سمت سرور
 * اصل: مخفی‌سازی در رابط کاربری هرگز کافی نیست؛ همه تصمیم‌ها این‌جا گرفته می‌شود.
 */
import { db } from "@/lib/db";
import type { CurrentUser } from "@/lib/session";
import { requireAdminApi, requireTeacherApi, requireUserApi } from "@/lib/guards";

/**
 * دسترسی مدیریت یک دوره: ادمین، یا مدرسی که این دوره به او اختصاص یافته است.
 * خروجی: کاربر مجاز یا null
 */
export async function requireCourseManager(
  courseId: number
): Promise<CurrentUser | null> {
  const user = await requireUserApi();
  if (!user) return null;

  if (user.role === "ADMIN") return user;

  if (user.role === "TEACHER") {
    const assigned = await db.teacherCourse.findUnique({
      where: { teacherId_courseId: { teacherId: user.id, courseId } },
      select: { id: true },
    });
    return assigned ? user : null;
  }

  return null;
}

/** فقط ادمین یا مدرس (هر دوره‌ای) */
export async function requireStaffApi(): Promise<CurrentUser | null> {
  return (await requireAdminApi()) ?? (await requireTeacherApi());
}

export interface TicketAccess {
  /** مشترک: هنرجوی صاحب تیکت، مدرس اختصاص‌یافته یا ادمین */
  canView: boolean;
  /** امکان ارسال پیام: مشترک = هنرجو/مدرس/ادمین */
  canReply: boolean;
  /** امکان تغییر وضعیت: فقط مدرس اختصاص‌یافته یا ادمین */
  canManage: boolean;
  user: CurrentUser;
}

/** تعیین سطح دسترسی کاربر جاری به یک تیکت */
export function ticketAccessFor(
  user: CurrentUser,
  ticket: { studentId: number; teacherId: number | null }
): TicketAccess {
  if (user.role === "ADMIN") {
    return { canView: true, canReply: true, canManage: true, user };
  }
  if (user.role === "TEACHER") {
    const mine = ticket.teacherId === user.id;
    return { canView: mine, canReply: mine, canManage: mine, user };
  }
  // STUDENT
  const mine = ticket.studentId === user.id;
  return { canView: mine, canReply: mine, canManage: false, user };
}
