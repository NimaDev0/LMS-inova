"use server";

import { revalidatePath } from "next/cache";
import { requireAdminApi } from "@/lib/guards";
import {
  deleteCompetitionAuditLogRows,
  type CompetitionAuditDeleteResult,
} from "@/lib/competition-audit-log";

/**
 * حذف دائمی رکوردهای تاریخچه تغییرات مسابقات (تکی و گروهی)
 *
 * این اکشن سرور فقط لایه احراز هویت است؛ اعتبارسنجی Zod، محدودیت تعداد،
 * جلوگیری از IDOR، بررسی وابستگی و تراکنش حذف در `deleteCompetitionAuditLogRows`
 * انجام می‌شود. کنترل ADMIN هم اینجا و هم در هسته تکرار می‌شود.
 */
export async function deleteCompetitionAuditLogsAction(input: {
  ids: number[];
  operation?: "single" | "bulk";
}): Promise<CompetitionAuditDeleteResult> {
  const admin = await requireAdminApi();
  if (!admin) {
    return { error: "فقط مدیر سامانه مجاز به حذف تاریخچه تغییرات مسابقات است." };
  }

  const result = await deleteCompetitionAuditLogRows({
    actor: admin,
    ids: Array.isArray(input?.ids) ? input.ids : [],
    operation: input?.operation === "bulk" ? "bulk" : "single",
  });

  if (result.success) revalidatePath("/admin/competitions/leaderboard");

  return result;
}
