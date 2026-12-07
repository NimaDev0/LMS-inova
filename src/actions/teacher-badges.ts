"use server";

import { revalidatePath } from "next/cache";
import { requireTeacherApi } from "@/lib/guards";
import { deleteTeacherBadgeAwards, type TeacherBadgeDeleteResult } from "@/lib/teacher-badges";

/**
 * حذف نشان هنرجویان توسط مدرس (تکی و گروهی)
 *
 * این اکشن سرور فقط لایه احراز هویت است؛ اعتبارسنجی شناسه‌ها، محدودیت تعداد،
 * بررسی دامنه دوره‌های مدرس و حذف فقط در جدول StudentBadge در
 * `deleteTeacherBadgeAwards` انجام می‌شود.
 */
export async function deleteTeacherBadgeAwardsAction(input: {
  ids: number[];
  operation?: "single" | "bulk";
}): Promise<TeacherBadgeDeleteResult> {
  const teacher = await requireTeacherApi();
  if (!teacher) return { error: "فقط مدرس مجاز به حذف نشان هنرجویان است." };

  const result = await deleteTeacherBadgeAwards({
    actor: teacher,
    ids: Array.isArray(input?.ids) ? input.ids : [],
    operation: input?.operation === "bulk" ? "bulk" : "single",
  });

  if (result.success) revalidatePath("/teacher/badges");

  return result;
}
