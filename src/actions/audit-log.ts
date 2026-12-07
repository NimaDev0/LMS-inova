"use server";

import { revalidatePath } from "next/cache";
import { requireAdminApi } from "@/lib/guards";
import { deleteAuditLogRows, type AuditLogDeleteResult } from "@/lib/audit-log";

/**
 * آپدیت ۱۵ — حذف دائمی رکوردهای Audit Log گیمیفیکیشن (تکی و گروهی)
 *
 * این اکشن سرور فقط لایه احراز هویت است؛ اعتبارسنجی شناسه‌ها، محدودیت تعداد،
 * جلوگیری از IDOR، تراکنش حذف و ثبت سابقه مستقل در `deleteAuditLogRows`
 * انجام می‌شود تا همان منطق در تست‌ها هم قابل اجرا باشد.
 */
export async function deleteAuditLogsAction(input: {
  ids: number[];
  operation?: "single" | "bulk";
}): Promise<AuditLogDeleteResult> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "فقط مدیر سامانه مجاز به حذف سابقه تغییرات است." };

  const result = await deleteAuditLogRows({
    actor: admin,
    ids: Array.isArray(input?.ids) ? input.ids : [],
    operation: input?.operation === "bulk" ? "bulk" : "single",
  });

  if (result.success) revalidatePath("/admin/gamification");

  return result;
}
