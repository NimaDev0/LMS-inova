"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { requireAdminApi } from "@/lib/guards";
import { scoreAdjustSchema, firstZodError, fdString } from "@/lib/validation";
import { adjustStudentScore } from "@/lib/scoring";
import type { ActionState } from "@/actions/students";

/** اصلاح امتیاز ثبت‌شده توسط ادمین — با ثبت علت و تاریخچه */
export async function adjustScoreAction(
  _prev: ActionState | null,
  formData: FormData
): Promise<ActionState> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };

  const studentScoreId = Number(fdString(formData, "studentScoreId"));
  if (!Number.isInteger(studentScoreId) || studentScoreId <= 0) {
    return { error: "شناسه امتیاز نامعتبر است." };
  }

  const parsed = scoreAdjustSchema.safeParse({
    score: Number(fdString(formData, "score")),
    reason: fdString(formData, "reason"),
  });
  if (!parsed.success) return { error: firstZodError(parsed.error) };

  const result = await adjustStudentScore({
    studentScoreId,
    score: parsed.data.score,
    reason: parsed.data.reason,
    actor: { id: admin.id, fullName: admin.fullName },
  });
  if (!result.ok) return { error: result.error };

  const row = await db.studentScore.findUnique({
    where: { id: studentScoreId },
    select: { assignment: { select: { id: true, courseId: true } } },
  });
  if (row) {
    revalidatePath(`/admin/assignments/${row.assignment.id}`);
    revalidatePath("/admin/assignments");
    revalidatePath(`/teacher/assignments/${row.assignment.id}`);
    revalidatePath("/teacher/assignments");
    revalidatePath("/admin/gamification");
    revalidatePath("/dashboard/progress");
  }
  return { success: "امتیاز اصلاح شد و در تاریخچه ثبت گردید." };
}

/** بازمحاسبه کامل امتیازها و رتبه‌ها — ابزار Reconciliation ادمین */
export async function recalculateScoresAction(): Promise<ActionState> {
  const admin = await getCurrentUser();
  if (!admin || admin.role !== "ADMIN" || !admin.isActive) {
    return { error: "دسترسی غیرمجاز است." };
  }

  const { recalculateAllScores } = await import("@/lib/scoring");
  const result = await recalculateAllScores({ id: admin.id, fullName: admin.fullName });

  revalidatePath("/admin/gamification");
  revalidatePath("/admin/assignments");
  revalidatePath("/teacher/assignments");
  revalidatePath("/dashboard/progress");
  revalidatePath("/dashboard/badges");
  return {
    success: `بازسازی انجام شد — ایجاد: ${result.created}، به‌روزرسانی: ${result.updated}، غیرفعال: ${result.deactivated}`,
  };
}
