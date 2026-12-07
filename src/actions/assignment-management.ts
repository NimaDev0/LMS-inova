"use server";

import { revalidatePath } from "next/cache";
import { requireAdminApi, requireTeacherApi } from "@/lib/guards";
import { deleteAssignments, type AssignmentDeleteResult } from "@/lib/assignment-admin";

/**
 * آپدیت ۱۷.۱ — حذف تکی/گروهی تکالیف با کنترل وابستگی
 *
 * لایه احراز هویت اینجا انجام می‌شود؛ اعتبارسنجی شناسه‌ها، محدودسازی مدرس به
 * دوره‌های خودش، بررسی پاسخ/نمره/سابقه/فایل و تراکنش حذف در `deleteAssignments`
 * است. حذف هیچ امتیاز، Badge، رتبه یا فایل هنرجویی را تغییر نمی‌دهد.
 */
export async function deleteAssignmentsAction(input: {
  ids: number[];
  operation?: "single" | "bulk";
}): Promise<AssignmentDeleteResult> {
  const actor = (await requireAdminApi()) ?? (await requireTeacherApi());
  if (!actor) {
    return { error: "فقط مدیر یا مدرس مجاز به حذف تکلیف است." };
  }

  const result = await deleteAssignments({
    actor,
    ids: Array.isArray(input?.ids) ? input.ids : [],
    operation: input?.operation === "bulk" ? "bulk" : "single",
  });

  if (result.deleted && result.deleted > 0) {
    revalidatePath("/admin/assignments");
    revalidatePath("/teacher/assignments");
    revalidatePath("/dashboard/assignments");
    revalidatePath("/teacher");
    revalidatePath("/admin");
  }

  return result;
}
