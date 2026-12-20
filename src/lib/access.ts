/**
 * کنترل دسترسی مشترک دوره‌ها و تیکت‌ها — سمت سرور
 * اصل: مخفی‌سازی در رابط کاربری هرگز کافی نیست؛ همه تصمیم‌ها این‌جا گرفته می‌شود.
 */
import { db } from "@/lib/db";
import type { CurrentUser } from "@/lib/session";
import { requireAdminApi, requireTeacherApi, requireUserApi } from "@/lib/guards";
import { isTeacherOfGroup } from "@/lib/course-groups";

/**
 * دسترسی مدیریت یک دوره: ادمین، یا مدرسی که این دوره به او اختصاص یافته است.
 * اگر groupId داده شود، تخصیص دقیق همان گروه لازم است (نه فقط کل دوره).
 * خروجی: کاربر مجاز یا null
 */
export async function requireCourseManager(
  courseId: number,
  groupId?: number | null
): Promise<CurrentUser | null> {
  const user = await requireUserApi();
  if (!user) return null;

  if (user.role === "ADMIN") return user;

  if (user.role === "TEACHER") {
    if (groupId) return (await isTeacherOfGroup(user.id, courseId, groupId)) ? user : null;
    const assigned = await db.teacherCourse.findFirst({
      where: { teacherId: user.id, courseId },
      select: { id: true },
    });
    return assigned ? user : null;
  }

  return null;
}

/**
 * دسترسی مدیریت یک گروه مشخص: ادمین یا مدرسِ همان گروه.
 * برای داده‌های گروه‌محور (جلسه، حضور، تکلیف، نمره، برنامه، مسابقه) از این استفاده کنید.
 */
export async function requireGroupManager(
  courseId: number,
  groupId: number | null | undefined
): Promise<CurrentUser | null> {
  const user = await requireUserApi();
  if (!user) return null;
  if (user.role === "ADMIN") return user;
  if (user.role !== "TEACHER" || !groupId) return null;
  return (await isTeacherOfGroup(user.id, courseId, groupId)) ? user : null;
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

/**
 * آیا هنرجوی تیکت عضو یکی از گروه‌های این مدرس است؟
 * تیکت با شناسه مستقیم نباید فقط به‌خاطر teacherId باز شود.
 */
export async function teacherTicketGroupAccess(
  teacherId: number,
  ticket: { studentId: number; courseId?: number | null }
): Promise<boolean> {
  const enrollment = await db.courseEnrollment.findFirst({
    where: {
      studentId: ticket.studentId,
      ...(ticket.courseId ? { courseId: ticket.courseId } : {}),
      groupId: { not: null },
    },
    select: { courseId: true, groupId: true },
  });
  if (!enrollment || !enrollment.groupId) return false;
  const assignment = await db.teacherCourse.findFirst({
    where: {
      teacherId,
      courseId: enrollment.courseId,
      groupId: enrollment.groupId,
    },
    select: { id: true },
  });
  return Boolean(assignment);
}

/**
 * نسخهٔ async کنترل دسترسی تیکت: مدرس علاوه بر teacherId باید مدرسِ گروه
 * هنرجو هم باشد. ادمین و هنرجو بدون تغییر.
 */
export async function ticketAccessForAsync(
  user: CurrentUser,
  ticket: { studentId: number; teacherId: number | null; courseId?: number | null }
): Promise<TicketAccess> {
  const base = ticketAccessFor(user, ticket);
  if (!base.canView || user.role !== "TEACHER") return base;
  const grouped = await teacherTicketGroupAccess(user.id, ticket);
  if (grouped) return base;
  return { ...base, canView: false, canReply: false, canManage: false };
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
