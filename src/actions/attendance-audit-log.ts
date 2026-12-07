"use server";

import { revalidatePath } from "next/cache";
import { requireAdminApi } from "@/lib/guards";
import {
  deleteAttendanceAuditLogRows,
  type AttendanceAuditDeleteResult,
} from "@/lib/attendance-audit-log";

/**
 * آپدیت ۱۷.۱ — حذف دائمی رکوردهای Audit Log حضور و غیاب (تکی و گروهی)
 *
 * این اکشن سرور فقط لایه احراز هویت است؛ اعتبارسنجی شناسه‌ها، محدودیت تعداد،
 * تراکنش حذف و ثبت سابقه مستقل در `deleteAttendanceAuditLogRows` انجام می‌شود.
 * حذف سابقه هیچ اثری روی `AttendanceRecord` و `AttendanceSession` ندارد.
 */
export async function deleteAttendanceAuditLogsAction(input: {
  ids: number[];
  operation?: "single" | "bulk";
}): Promise<AttendanceAuditDeleteResult> {
  const admin = await requireAdminApi();
  if (!admin) {
    return { error: "فقط مدیر سامانه مجاز به حذف سابقه تغییرات حضور و غیاب است." };
  }

  const result = await deleteAttendanceAuditLogRows({
    actor: admin,
    ids: Array.isArray(input?.ids) ? input.ids : [],
    operation: input?.operation === "bulk" ? "bulk" : "single",
  });

  if (result.success) {
    revalidatePath("/admin/attendance");
    revalidatePath("/admin/attendance/[sessionId]", "page");
  }

  return result;
}
