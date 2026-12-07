/**
 * سیستم اعلان داخلی — فقط برای کاربران مجاز و بدون تکرار غیرضروری
 */
import { db } from "@/lib/db";

export const NOTIFICATION_TYPES = {
  ASSIGNMENT_PUBLISHED: "ASSIGNMENT_PUBLISHED",
  SUBMISSION_RECEIVED: "SUBMISSION_RECEIVED",
  REVISION_REQUESTED: "REVISION_REQUESTED",
  SUBMISSION_RESUBMITTED: "SUBMISSION_RESUBMITTED",
  ASSIGNMENT_EVALUATED: "ASSIGNMENT_EVALUATED",
  SCORE_RECORDED: "SCORE_RECORDED",
  BADGE_EARNED: "BADGE_EARNED",
  RANK_PROMOTED: "RANK_PROMOTED",
  MONTHLY_TOP: "MONTHLY_TOP",
  // ---------- آپدیت ۰۴: حضور و غیاب ----------
  ATTENDANCE_SESSION_STARTED: "ATTENDANCE_SESSION_STARTED",
  ATTENDANCE_SESSION_ENDED: "ATTENDANCE_SESSION_ENDED",
  ATTENDANCE_RECORDED: "ATTENDANCE_RECORDED",
  ATTENDANCE_NOT_RECORDED: "ATTENDANCE_NOT_RECORDED",
  // ---------- آپدیت ۰۷: برنامه هفتگی ----------
  SCHEDULE_CREATED: "SCHEDULE_CREATED",
  SCHEDULE_UPDATED: "SCHEDULE_UPDATED",
  SCHEDULE_CANCELLED: "SCHEDULE_CANCELLED",
  SCHEDULE_REACTIVATED: "SCHEDULE_REACTIVATED",
  // ---------- آپدیت ۰۸: مسابقات ----------
  COMPETITION_PUBLISHED: "COMPETITION_PUBLISHED",
  COMPETITION_STARTING_SOON: "COMPETITION_STARTING_SOON",
  COMPETITION_STARTED: "COMPETITION_STARTED",
  COMPETITION_ENDING_SOON: "COMPETITION_ENDING_SOON",
  COMPETITION_SUBMISSION_RECEIVED: "COMPETITION_SUBMISSION_RECEIVED",
  COMPETITION_SUBMISSION_REPLACED: "COMPETITION_SUBMISSION_REPLACED",
  COMPETITION_ENDED: "COMPETITION_ENDED",
  COMPETITION_JUDGED: "COMPETITION_JUDGED",
  COMPETITION_SCORE_RECORDED: "COMPETITION_SCORE_RECORDED",
  COMPETITION_CANCELLED: "COMPETITION_CANCELLED",
  COMPETITION_SCHEDULE_CHANGED: "COMPETITION_SCHEDULE_CHANGED",
} as const;

export interface NotificationInput {
  userId: number;
  type: string;
  title: string;
  body?: string;
  href?: string | null;
  dedupeKey?: string | null;
}

/** ایجاد اعلان؛ در صورت وجود dedupeKey تکراری، اعلان جدید ساخته نمی‌شود */
export async function notify(input: NotificationInput): Promise<boolean> {
  try {
    if (input.dedupeKey) {
      const existing = await db.notification.findUnique({
        where: { dedupeKey: input.dedupeKey },
        select: { id: true },
      });
      if (existing) return false;
    }
    await db.notification.create({
      data: {
        userId: input.userId,
        type: input.type,
        title: input.title,
        body: input.body ?? "",
        href: input.href ?? null,
        dedupeKey: input.dedupeKey ?? null,
      },
    });
    return true;
  } catch (error) {
    console.error("[notify]", error instanceof Error ? error.message : error);
    return false;
  }
}

/** ارسال یک اعلان به چند کاربر (با dedupeKey یکتا برای هر کاربر) */
export async function notifyMany(
  userIds: number[],
  input: Omit<NotificationInput, "userId" | "dedupeKey"> & { dedupeBase?: string }
): Promise<void> {
  const unique = Array.from(new Set(userIds));
  for (const userId of unique) {
    await notify({
      userId,
      type: input.type,
      title: input.title,
      body: input.body,
      href: input.href,
      dedupeKey: input.dedupeBase ? `${input.dedupeBase}:u${userId}` : null,
    });
  }
}

export async function unreadNotificationCount(userId: number): Promise<number> {
  return db.notification.count({ where: { userId, isRead: false } });
}

/**
 * اعلان انتشار تکلیف برای هنرجو — با dedupeKey یکتا، بنابراین تکرار نمی‌شود.
 * تکالیفی که زمان انتشارشان فرا نرسیده باشد، اعلانی تولید نمی‌کنند.
 */
export async function notifyAssignmentPublished(
  studentId: number,
  assignment: { id: number; title: string; publishedAt: Date }
): Promise<void> {
  if (assignment.publishedAt.getTime() > Date.now()) return;
  await notify({
    userId: studentId,
    type: NOTIFICATION_TYPES.ASSIGNMENT_PUBLISHED,
    title: `تکلیف جدید: ${assignment.title}`,
    body: "تکلیف تازه‌ای در یکی از دوره‌های شما منتشر شد.",
    href: `/dashboard/assignments/${assignment.id}`,
    dedupeKey: `notif:publish:${assignment.id}:u${studentId}`,
  });
}

/**
 * آپدیت ۱۲ — اعلان انتشار چند تکلیف با یک کوئری
 *
 * قبلاً برای هر تکلیف یک `notification.findUnique` جدا اجرا می‌شد (N+1 در
 * `/dashboard/assignments`). این‌جا dedupeKeyهای همهٔ تکالیف یک‌جا خوانده می‌شود
 * و فقط اعلان‌های ساخته‌نشده درج می‌شوند؛ نوع، متن، لینک، dedupeKey و وضعیت
 * خوانده‌نشده دقیقاً مانند notify() است. شرط «زمان انتشار فرا رسیده باشد» هم
 * بدون تغییر حفظ می‌شود.
 */
export async function notifyAssignmentsPublished(
  studentId: number,
  assignments: Array<{ id: number; title: string; publishedAt: Date }>
): Promise<number> {
  const now = Date.now();
  const candidates = assignments
    .filter((assignment) => assignment.publishedAt.getTime() <= now)
    .map((assignment) => ({
      ...assignment,
      dedupeKey: `notif:publish:${assignment.id}:u${studentId}`,
    }));
  if (candidates.length === 0) return 0;

  try {
    const existing = await db.notification.findMany({
      where: { dedupeKey: { in: candidates.map((item) => item.dedupeKey) } },
      select: { dedupeKey: true },
    });
    const seen = new Set(existing.map((row) => row.dedupeKey));
    const missing = candidates.filter((item) => !seen.has(item.dedupeKey));
    if (missing.length === 0) return 0;

    const created = await db.notification.createMany({
      data: missing.map((item) => ({
        userId: studentId,
        type: NOTIFICATION_TYPES.ASSIGNMENT_PUBLISHED,
        title: `تکلیف جدید: ${item.title}`,
        body: "تکلیف تازه‌ای در یکی از دوره‌های شما منتشر شد.",
        href: `/dashboard/assignments/${item.id}`,
        dedupeKey: item.dedupeKey,
      })),
    });
    return created.count;
  } catch (error) {
    console.error(
      "[notifyAssignmentsPublished]",
      error instanceof Error ? error.message : error
    );
    // در صورت برخورد هم‌زمان با dedupeKey یکتا، مسیر تکی همان رفتار قبلی را حفظ می‌کند
    for (const item of candidates) {
      await notify({
        userId: studentId,
        type: NOTIFICATION_TYPES.ASSIGNMENT_PUBLISHED,
        title: `تکلیف جدید: ${item.title}`,
        body: "تکلیف تازه‌ای در یکی از دوره‌های شما منتشر شد.",
        href: `/dashboard/assignments/${item.id}`,
        dedupeKey: item.dedupeKey,
      });
    }
    return 0;
  }
}
