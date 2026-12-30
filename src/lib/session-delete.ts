/**
 * حذف جلسه با مدیریت اتمیک مثبت‌ها و امتیازهای هنرجویان
 *
 * - کنترل دسترسی و انتخاب کاربر دوباره در همین تابع و داخل Transaction بررسی می‌شود.
 * - مثبت‌ها فقط با انتخاب صریح DELETE_POSITIVES حذف می‌شوند؛ در حالت دیگر ارتباط
 *   آن‌ها با جلسه خالی می‌شود و تاریخچه و امتیازها دست‌نخورده می‌مانند.
 * - امتیاز هر مثبت در ستون score ذخیره است و مجموع امتیاز هنرجو از همین ردیف‌ها
 *   محاسبه می‌شود؛ بنابراین با حفظ ردیف‌ها امتیاز دوباره اضافه یا بازمحاسبه نمی‌شود.
 */
import { db } from "@/lib/db";
import { invalidateGamificationCaches } from "@/lib/gamification";
import type { CurrentUser } from "@/lib/session";

export type SessionDeleteChoice = "KEEP_POSITIVES" | "DELETE_POSITIVES";

export interface SessionDeleteOutcome {
  courseId: number;
  title: string;
  positiveCount: number;
  deletedPositives: number;
  keptPositives: number;
  fileKeys: string[];
}

export interface SessionDeleteResult {
  error?: string;
  outcome?: SessionDeleteOutcome;
}

class SessionDeleteError extends Error {}

export async function deleteSessionWithChoice(
  user: CurrentUser,
  sessionId: number,
  choice?: SessionDeleteChoice | null
): Promise<SessionDeleteResult> {
  if (!Number.isInteger(sessionId) || sessionId <= 0) {
    return { error: "شناسه جلسه نامعتبر است." };
  }
  if (!user || !user.isActive || (user.role !== "ADMIN" && user.role !== "TEACHER")) {
    return { error: "شما اجازه حذف جلسه را ندارید." };
  }
  if (choice != null && choice !== "KEEP_POSITIVES" && choice !== "DELETE_POSITIVES") {
    return { error: "نحوه حذف جلسه معتبر نیست." };
  }

  try {
    const outcome = await db.$transaction(async (tx): Promise<SessionDeleteOutcome> => {
      const existing = await tx.session.findUnique({
        where: { id: sessionId },
        select: { id: true, courseId: true, groupId: true, title: true },
      });
      if (!existing) {
        throw new SessionDeleteError("جلسه موردنظر پیدا نشد یا قبلاً حذف شده است.");
      }

      // کنترل دسترسی سمت سرور: ادمین یا مدرسِ همان گروه
      if (user.role === "TEACHER") {
        if (!existing.groupId) {
          throw new SessionDeleteError("شما اجازه مدیریت جلسات این گروه را ندارید.");
        }
        const assigned = await tx.teacherCourse.findFirst({
          where: {
            teacherId: user.id,
            courseId: existing.courseId,
            groupId: existing.groupId,
          },
          select: { id: true },
        });
        if (!assigned) {
          throw new SessionDeleteError("شما اجازه مدیریت جلسات این گروه را ندارید.");
        }
      }

      const attendance = await tx.attendanceSession.findUnique({
        where: { sessionId },
        select: { id: true },
      });

      let positiveCount = 0;
      let deletedPositives = 0;

      if (attendance) {
        positiveCount = await tx.attendancePositive.count({
          where: { attendanceSessionId: attendance.id },
        });
        if (positiveCount > 0) {
          if (choice === "DELETE_POSITIVES") {
            const removed = await tx.attendancePositive.deleteMany({
              where: { attendanceSessionId: attendance.id },
            });
            deletedPositives = removed.count;
          } else if (choice === "KEEP_POSITIVES") {
            await tx.attendancePositive.updateMany({
              where: { attendanceSessionId: attendance.id },
              data: { attendanceSessionId: null },
            });
          } else {
            throw new SessionDeleteError(
              "برای این جلسه مثبت و امتیاز ثبت شده است؛ انتخاب نحوه حذف الزامی است."
            );
          }
        }
      }

      const materials = await tx.material.findMany({
        where: { sessionId },
        select: { filePath: true },
      });
      const fileKeys = materials
        .map((m) => m.filePath)
        .filter((k): k is string => Boolean(k));

      await tx.material.deleteMany({ where: { sessionId } });
      await tx.message.updateMany({ where: { sessionId }, data: { sessionId: null } });
      await tx.session.delete({ where: { id: sessionId } });

      return {
        courseId: existing.courseId,
        title: existing.title,
        positiveCount,
        deletedPositives,
        keptPositives: positiveCount - deletedPositives,
        fileKeys,
      };
    });

    if (outcome.deletedPositives > 0) invalidateGamificationCaches();
    return { outcome };
  } catch (error) {
    if (error instanceof SessionDeleteError) return { error: error.message };
    console.error("[session-delete]", error instanceof Error ? error.message : error);
    return { error: "حذف جلسه ناموفق بود. دوباره تلاش کنید." };
  }
}
