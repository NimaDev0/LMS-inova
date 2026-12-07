/**
 * آپدیت ۱۵ — ثابت‌ها و کمک‌کننده‌های مشترک سرور/کلاینت Audit Log
 *
 * این فایل هیچ وابستگی سمت Node ندارد (بدون node:crypto) تا کامپوننت کلاینت
 * هم بتواند فقط همین‌ها را وارد کند.
 */

/** تعداد رکورد در هر صفحه — طبق نیاز آپدیت ۱۵ */
export const AUDIT_LOG_PAGE_SIZE = 10;

/** سقف شناسه در یک درخواست حذف گروهی */
export const AUDIT_LOG_DELETE_LIMIT = 50;

/** تعداد کل صفحات — با ۱۰ رکورد یا کمتر فقط یک صفحه وجود دارد */
export function auditLogTotalPages(total: number): number {
  if (!Number.isFinite(total) || total <= 0) return 1;
  return Math.max(1, Math.ceil(total / AUDIT_LOG_PAGE_SIZE));
}

/** ساخت آدرس یک صفحه — تنها پارامتر آدرس، همان صفحه است */
export function auditLogPageHref(basePath: string, page: number): string {
  return page > 1 ? `${basePath}?auditPage=${page}` : basePath;
}
