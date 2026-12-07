/**
 * آپدیت ۱۴ — کمک‌کننده‌های صندوق پیام‌ها
 *
 * 「حذف از صندوق」 فقط یک ردیف در TicketInboxDeletion می‌سازد؛ پیام و مکالمه
 * برای سایر طرف‌ها و در صفحهٔ جزئیات دست‌نخورده می‌ماند. این فایل فیلتر مشترک
 * مالکیت/صندوق و ابزارهای صفحه‌بندی سمت سرور را نگه می‌دارد.
 */

/** تعداد پیام در هر صفحه — طبق نیاز آپدیت ۱۴ */
export const TICKETS_PAGE_SIZE = 10;

import type { CurrentUser } from "@/lib/session";

/**
 * شرط مالکیت صندوق هر نقش — تنها منبع حقیقت برای فهرست و برای اکشن حذف.
 * هنرجو: تنها تیکت‌های خودش؛ مدرس: تیکت‌های اختصاص‌یافته به خودش؛ ادمین: همه
 * تیکت‌ها (اما حذف فقط از صندوق خودِ ادمین انجام می‌شود).
 */
export function inboxOwnershipFilter(user: Pick<CurrentUser, "id" | "role">) {
  if (user.role === "ADMIN") return {};
  if (user.role === "TEACHER") return { teacherId: user.id };
  return { studentId: user.id };
}

/** فیلتر «این پیام از صندوق این کاربر حذف نشده باشد» */
export function inboxVisibilityFilter(userId: number) {
  return { inboxDeletions: { none: { userId } } };
}

/** شمارهٔ صفحهٔ معتبر از پارامتر آدرس (پیش‌فرض ۱) */
export function parsePageParam(value: string | string[] | undefined): number {
  const raw = Array.isArray(value) ? value[0] : value;
  const page = Number(raw);
  return Number.isInteger(page) && page > 0 ? page : 1;
}

/** محدودکردن صفحه به بازهٔ معتبر؛ اگر آخرین صفحه حذف شد، به آخرین صفحهٔ موجود برمی‌گردد */
export function clampPage(page: number, totalPages: number): number {
  if (!Number.isFinite(page) || page < 1) return 1;
  return Math.min(page, Math.max(1, totalPages));
}

/** ساخت آدرس یک صفحه با حفظ فیلترهای فعلی */
export function pageHref(basePath: string, filterQuery: string, page: number): string {
  const params = new URLSearchParams(filterQuery);
  if (page > 1) params.set("page", String(page));
  else params.delete("page");
  const qs = params.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}

/** رشتهٔ فیلترهای بدون page — برای ساخت آدرس در کلاینت */
export function filterQueryWithoutPage(
  entries: Record<string, string | number | null | undefined>
): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(entries)) {
    if (value === null || value === undefined || value === "") continue;
    params.set(key, String(value));
  }
  return params.toString();
}
