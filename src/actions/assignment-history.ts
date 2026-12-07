"use server";

import { revalidatePath } from "next/cache";
import { requireAdminApi, requireTeacherApi } from "@/lib/guards";
import {
  deleteAssignmentHistoryRows,
  type AssignmentHistoryDeleteResult,
} from "@/lib/assignment-history";

/**
 * آپدیت ۱۷ — حذف تکی/گروهی رکوردهای تاریخچه تکلیف
 *
 * لایه احراز هویت اینجا انجام می‌شود؛ اعتبارسنجی Zod، بررسی مالکیت رکوردها
 * (مدرس فقط دوره‌های خودش)، تراکنش و ثبت سابقه در `deleteAssignmentHistoryRows`
 * است تا همان منطق در تست هم قابل اجرا باشد.
 */
export async function deleteAssignmentHistoryAction(input: {
  ids: number[];
  operation?: "single" | "bulk";
}): Promise<AssignmentHistoryDeleteResult> {
  const actor = (await requireAdminApi()) ?? (await requireTeacherApi());
  if (!actor) {
    return { error: "فقط مدیر یا مدرس مجاز به حذف تاریخچه تکلیف است." };
  }

  const result = await deleteAssignmentHistoryRows({
    actor,
    ids: Array.isArray(input?.ids) ? input.ids : [],
    operation: input?.operation === "bulk" ? "bulk" : "single",
  });

  if (result.success) {
    revalidatePath("/admin/assignments/history");
    revalidatePath("/teacher/assignments/history");
  }

  return result;
}
