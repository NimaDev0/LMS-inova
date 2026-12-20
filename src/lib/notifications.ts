/**
 * سیستم اعلان داخلی — فقط برای کاربران مجاز و بدون تکرار غیرضروری
 */
import { db } from "@/lib/db";
import type { CurrentUser } from "@/lib/session";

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
  TICKET_MESSAGE: "TICKET_MESSAGE",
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

/**
 * آپدیت ۲۷ — اعلان پیام/تیکت
 *
 * هر پیام جدید در یک گفتگو، برای طرف مقابل (و نه فرستنده) یک اعلان می‌سازد.
 * به‌ازای هر گفتگو فقط یک اعلان خوانده‌نشده نگه داشته می‌شود؛ پیام‌های
 * پشت‌سرهم همان اعلان را به‌روز می‌کنند (createdAt و عنوان) و اعلان تکراری
 * نمی‌سازند. اگر اعلان قبلی خوانده شده باشد، همان ردیف دوباره «خوانده‌نشده»
 * می‌شود.
 *
 * گیرنده فقط کسی است که طبق قوانین گروهی حق دیدن گفتگو را دارد.
 */
export async function notifyTicketMessage(params: {
  ticketId: number;
  studentId: number;
  teacherId: number | null;
  courseId: number | null;
  sender: CurrentUser;
}): Promise<void> {
  const { ticketId, studentId, teacherId, courseId, sender } = params;
  try {
    const recipients: number[] = [];
    let managementRecipientId: number | null = null;
    if (sender.role !== "STUDENT") recipients.push(studentId);
    if (sender.role !== "TEACHER" && teacherId) {
      const target = await db.user.findUnique({
        where: { id: teacherId },
        select: { role: true, isActive: true },
      });
      if (target?.isActive && target.role === "ADMIN") {
        // گیرنده مدیریت سامانه: اعلان به همان حساب مدیریتی
        recipients.push(teacherId);
        managementRecipientId = teacherId;
      } else if (target?.isActive && target.role === "TEACHER") {
        const row = await db.courseEnrollment.findFirst({
          where: {
            studentId,
            ...(courseId ? { courseId } : {}),
            groupId: { not: null },
          },
          select: { courseId: true, groupId: true },
        });
        if (row?.groupId) {
          const assigned = await db.teacherCourse.findFirst({
            where: {
              teacherId,
              courseId: row.courseId,
              groupId: row.groupId,
            },
            select: { id: true },
          });
          if (assigned) recipients.push(teacherId);
        }
      }
    }

    for (const userId of Array.from(new Set(recipients))) {
      if (userId === sender.id) continue;
      const dedupeKey = `notif:ticket:${ticketId}:u${userId}`;
      const href =
        userId === studentId
          ? `/dashboard/tickets/${ticketId}`
          : userId === managementRecipientId
            ? `/admin/tickets/${ticketId}`
            : userId === teacherId
              ? `/teacher/tickets/${ticketId}`
              : `/admin/tickets/${ticketId}`;
      const title = `پیام جدید از ${sender.fullName}`;

      const existing = await db.notification.findUnique({
        where: { dedupeKey },
        select: { id: true },
      });

      if (existing) {
        await db.notification.update({
          where: { id: existing.id },
          data: {
            title,
            body: "",
            href,
            isRead: false,
            readAt: null,
            createdAt: new Date(),
          },
        });
      } else {
        await db.notification.create({
          data: {
            userId,
            type: NOTIFICATION_TYPES.TICKET_MESSAGE,
            title,
            body: "",
            href,
            dedupeKey,
          },
        });
      }
    }
  } catch (error) {
    console.error("[notifyTicketMessage]", error instanceof Error ? error.message : error);
  }
}
