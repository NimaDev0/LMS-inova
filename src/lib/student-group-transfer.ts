/**
 * آپدیت ۲۸ — هسته مشترک انتقال گروه هنرجو (تکی و گروهی)
 *
 * مدل داده: `CourseEnrollment` برای هر (هنرجو، دوره) فقط یک ردیف دارد
 * (`@@unique([studentId, courseId])`) و `groupId` همان ردیف، عضویت فعال گروه
 * را نشان می‌دهد. پس انتقال = به‌روزرسانی همین `groupId`:
 *  - هیچ ردیف فعالی در گروه مبدأ باقی نمی‌ماند (ردیف دیگری وجود ندارد)
 *  - عضویت فعال هم‌زمان در دو گروه یک دوره ممکن نیست (کلید یکتا)
 *  - سوابق آموزشی (نمره، تکلیف، ارسال، ارزیابی، نشان) و حضور و غیاب جلسات
 *    گذشته `groupId` تاریخی خود را دارند و تغییر نمی‌کنند
 *
 * همه به‌روزرسانی‌ها در یک تراکنش اجرا می‌شود؛ اگر یکی شکست بخورد هیچ تغییری
 * ثبت نمی‌شود (Rollback کامل).
 */
import type { PrismaClient } from "@prisma/client";
import { db } from "@/lib/db";

export const BULK_GROUP_TRANSFER_MAX = 200;

export interface GroupTransferMove {
  enrollmentId: number;
  studentId: number;
  fullName: string;
  fromGroupId: number | null;
  fromGroupCode: string | null;
}

export interface GroupTransferSkip {
  studentId: number;
  fullName: string;
  groupId: number;
  groupCode: string;
}

export type GroupTransferInvalidReason = "NOT_STUDENT" | "NOT_ENROLLED";

export interface GroupTransferInvalid {
  studentId: number;
  fullName: string;
  reason: GroupTransferInvalidReason;
}

export type GroupTransferFailureCode =
  | "INVALID_INPUT"
  | "COURSE_NOT_FOUND"
  | "TARGET_NOT_IN_COURSE"
  | "TARGET_INACTIVE"
  | "INVALID_STUDENTS"
  | "NOTHING_TO_MOVE"
  | "TRANSACTION_FAILED";

export type GroupTransferOutcome =
  | {
      ok: true;
      courseTitle: string;
      target: { id: number; code: string };
      moved: GroupTransferMove[];
      skipped: GroupTransferSkip[];
    }
  | {
      ok: false;
      code: GroupTransferFailureCode;
      message: string;
      invalid: GroupTransferInvalid[];
    };

function fail(
  code: GroupTransferFailureCode,
  message: string,
  invalid: GroupTransferInvalid[] = []
): GroupTransferOutcome {
  return { ok: false, code, message, invalid };
}

/** خطای داخلی برای شکست وسط تراکنش — باعث Rollback می‌شود */
class GroupTransferRollback extends Error {}

/**
 * انتقال یک یا چند هنرجو از گروه فعلی به گروه مقصد در یک دوره.
 * `client` فقط برای تست (دیتابیس آزمایشی) قابل تزریق است.
 */
export async function runGroupTransfer(input: {
  studentIds: number[];
  courseId: number;
  groupId: number;
  client?: PrismaClient;
}): Promise<GroupTransferOutcome> {
  const client = input.client ?? db;

  const studentIds = Array.from(
    new Set(input.studentIds.filter((id) => Number.isInteger(id) && id > 0))
  );
  if (studentIds.length === 0) return fail("INVALID_INPUT", "حداقل یک هنرجو را انتخاب کنید.");
  if (studentIds.length > BULK_GROUP_TRANSFER_MAX) {
    return fail(
      "INVALID_INPUT",
      `حداکثر ${BULK_GROUP_TRANSFER_MAX} هنرجو در هر انتقال قابل انتخاب است.`
    );
  }
  if (!Number.isInteger(input.courseId) || input.courseId <= 0) {
    return fail("INVALID_INPUT", "شناسه دوره نامعتبر است.");
  }
  if (!Number.isInteger(input.groupId) || input.groupId <= 0) {
    return fail("INVALID_INPUT", "انتخاب گروه مقصد الزامی است.");
  }

  const course = await client.course.findUnique({
    where: { id: input.courseId },
    select: { id: true, title: true },
  });
  if (!course) return fail("COURSE_NOT_FOUND", "دوره موردنظر پیدا نشد.");

  const target = await client.courseGroup.findUnique({
    where: { id: input.groupId },
    select: { id: true, code: true, courseId: true, isActive: true },
  });
  if (!target || target.courseId !== course.id) {
    return fail("TARGET_NOT_IN_COURSE", "گروه مقصد متعلق به این دوره نیست.");
  }
  if (!target.isActive) return fail("TARGET_INACTIVE", "گروه مقصد غیرفعال است.");

  // نقش و ثبت‌نام همه شناسه‌ها دوباره از دیتابیس خوانده می‌شود (ضد IDOR)
  const [users, enrollments] = await Promise.all([
    client.user.findMany({
      where: { id: { in: studentIds } },
      select: { id: true, fullName: true, role: true },
    }),
    client.courseEnrollment.findMany({
      where: { studentId: { in: studentIds }, courseId: course.id },
      select: {
        id: true,
        studentId: true,
        groupId: true,
        group: { select: { code: true } },
      },
    }),
  ]);

  const userById = new Map(users.map((user) => [user.id, user]));
  const enrollmentByStudent = new Map(enrollments.map((row) => [row.studentId, row]));

  const invalid: GroupTransferInvalid[] = [];
  for (const id of studentIds) {
    const user = userById.get(id);
    if (!user || user.role !== "STUDENT") {
      invalid.push({ studentId: id, fullName: user?.fullName ?? `شناسه ${id}`, reason: "NOT_STUDENT" });
      continue;
    }
    if (!enrollmentByStudent.has(id)) {
      invalid.push({ studentId: id, fullName: user.fullName, reason: "NOT_ENROLLED" });
    }
  }

  if (invalid.length > 0) {
    const names = invalid.slice(0, 5).map((row) => `«${row.fullName}»`).join("، ");
    const more = invalid.length > 5 ? " و ..." : "";
    return fail(
      "INVALID_STUDENTS",
      `${invalid.length} هنرجو برای انتقال در این دوره معتبر نیست (${names}${more}). هیچ تغییری ثبت نشد.`,
      invalid
    );
  }

  const moved: GroupTransferMove[] = [];
  const skipped: GroupTransferSkip[] = [];
  for (const enrollment of enrollments) {
    const user = userById.get(enrollment.studentId);
    if (!user) continue;
    if (enrollment.groupId === target.id) {
      skipped.push({
        studentId: enrollment.studentId,
        fullName: user.fullName,
        groupId: target.id,
        groupCode: target.code,
      });
      continue;
    }
    moved.push({
      enrollmentId: enrollment.id,
      studentId: enrollment.studentId,
      fullName: user.fullName,
      fromGroupId: enrollment.groupId,
      fromGroupCode: enrollment.group?.code ?? null,
    });
  }

  if (moved.length === 0) {
    return fail("NOTHING_TO_MOVE", "همه هنرجویان انتخاب‌شده از قبل در گروه مقصد هستند.");
  }

  try {
    await client.$transaction(async (tx) => {
      for (const move of moved) {
        // بازخوانی داخل تراکنش: اگر ردیف در این فاصله عوض شده باشد، کل عملیات برمی‌گردد
        const current = await tx.courseEnrollment.findUnique({
          where: { id: move.enrollmentId },
          select: { studentId: true, courseId: true, groupId: true },
        });
        if (
          !current ||
          current.studentId !== move.studentId ||
          current.courseId !== course.id
        ) {
          throw new GroupTransferRollback(
            "یکی از ثبت‌نام‌ها در میانه عملیات تغییر کرد؛ انتقال انجام نشد."
          );
        }
        if (current.groupId === target.id) continue;
        await tx.courseEnrollment.update({
          where: { id: move.enrollmentId },
          data: { groupId: target.id },
        });
      }
    });
  } catch (error) {
    return fail(
      "TRANSACTION_FAILED",
      error instanceof GroupTransferRollback
        ? error.message
        : "انتقال گروهی ناموفق بود؛ هیچ تغییری ثبت نشد."
    );
  }

  return {
    ok: true,
    courseTitle: course.title,
    target: { id: target.id, code: target.code },
    moved,
    skipped,
  };
}
