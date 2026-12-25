"use server";

/**
 * Server Actionهای «نشست‌های فعال» ادمین
 *
 * کنترل دسترسی و شناسه ادمین کاملاً سمت سرور از نشست احراز هویت‌شده خوانده می‌شود؛
 * هیچ شناسه کاربری از ورودی کلاینت پذیرفته نمی‌شود.
 */
import { revalidatePath } from "next/cache";
import { requireAdminApi } from "@/lib/guards";
import { getCurrentSessionId } from "@/lib/session";
import { revokeAdminSession, revokeOtherAdminSessions } from "@/lib/admin-sessions";
import { writeAudit } from "@/lib/audit";

export interface AdminSessionActionState {
  error?: string;
  success?: string;
}

const REASON_MESSAGES: Record<string, string> = {
  NO_CURRENT_SESSION: "نشست فعلی شناسایی نشد؛ صفحه را بازخوانی کنید.",
  CURRENT_SESSION: "نشست فعلی از این بخش قابل لغو نیست.",
  NOT_FOUND: "نشست موردنظر پیدا نشد یا متعلق به حساب شما نیست.",
};

/** خروج از یک دستگاه دیگرِ همین ادمین */
export async function revokeAdminSessionAction(
  sessionId: number
): Promise<AdminSessionActionState> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };
  if (!Number.isInteger(sessionId) || sessionId <= 0) {
    return { error: "شناسه نشست نامعتبر است." };
  }

  const currentSessionId = await getCurrentSessionId();
  const result = await revokeAdminSession(admin.id, currentSessionId, sessionId);
  if (!result.ok) {
    return { error: REASON_MESSAGES[result.reason] ?? "لغو نشست ناموفق بود." };
  }

  await writeAudit({
    actor: { id: admin.id, fullName: admin.fullName },
    action: "ADMIN_SESSION_REVOKED",
    entityType: "AuthSession",
    entityId: sessionId,
    details: { deleted: result.deleted },
  });

  revalidatePath("/admin/sessions");
  return { success: "نشست انتخاب‌شده بسته شد." };
}

/** خروج از همه دستگاه‌های دیگر با حفظ نشست فعلی */
export async function revokeOtherAdminSessionsAction(): Promise<AdminSessionActionState> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };

  const currentSessionId = await getCurrentSessionId();
  const result = await revokeOtherAdminSessions(admin.id, currentSessionId);
  if (!result.ok) {
    return { error: REASON_MESSAGES[result.reason] ?? "لغو نشست‌ها ناموفق بود." };
  }

  if (result.deleted > 0) {
    await writeAudit({
      actor: { id: admin.id, fullName: admin.fullName },
      action: "ADMIN_OTHER_SESSIONS_REVOKED",
      entityType: "AuthSession",
      entityId: currentSessionId,
      details: { deleted: result.deleted },
    });
  }

  revalidatePath("/admin/sessions");
  return {
    success:
      result.deleted > 0
        ? "از همه دستگاه‌های دیگر خارج شدید."
        : "دستگاه دیگری برای خروج وجود نداشت.",
  };
}
