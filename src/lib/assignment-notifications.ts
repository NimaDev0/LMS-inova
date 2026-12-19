/**
 * گیرندگان اعلان ارسال تکلیف — بر اساس گروه واقعی تکلیف و هنرجو
 *
 * قواعد سرور:
 *  - گروه از رکورد معتبر دیتابیس استخراج می‌شود (groupId تکلیف، در غیر این صورت
 *    گروه ثبت‌نام هنرجو در همان دوره). هیچ ورودی کلاینت پذیرفته نمی‌شود.
 *  - فقط مدرسان تخصیص‌یافته به همان «دوره + گروه» اعلان می‌گیرند؛ عضویت در
 *    دوره به‌تنهایی کافی نیست.
 *  - اگر گروه قابل تشخیص نباشد (داده قدیمی بدون گروه)، رفتار قبلی حفظ می‌شود و
 *    مدرسان دوره اعلان می‌گیرند.
 *  - خروجی یکتا و بدون تکرار است.
 */
import { db } from "@/lib/db";

export async function resolveSubmissionRecipientTeacherIds(params: {
  courseId: number;
  assignmentGroupId: number | null;
  studentId: number;
}): Promise<number[]> {
  const { courseId, studentId } = params;

  let groupId: number | null = null;

  if (params.assignmentGroupId) {
    const group = await db.courseGroup.findFirst({
      where: { id: params.assignmentGroupId, courseId },
      select: { id: true },
    });
    if (group) groupId = group.id;
  }

  if (groupId === null) {
    const enrollment = await db.courseEnrollment.findFirst({
      where: { studentId, courseId },
      select: { groupId: true },
    });
    if (enrollment?.groupId) {
      const group = await db.courseGroup.findFirst({
        where: { id: enrollment.groupId, courseId },
        select: { id: true },
      });
      if (group) groupId = group.id;
    }
  }

  const rows = await db.teacherCourse.findMany({
    where: groupId !== null ? { courseId, groupId } : { courseId },
    select: { teacherId: true },
  });

  return Array.from(new Set(rows.map((row) => row.teacherId)));
}
