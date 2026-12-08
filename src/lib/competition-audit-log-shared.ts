/**
 * ثابت‌ها و کمک‌کننده‌های مشترک سرور/کلاینت تاریخچه تغییرات مسابقات
 *
 * این فایل هیچ وابستگی سمت Node ندارد (بدون node:crypto یا Prisma) تا کامپوننت
 * کلاینت هم بتواند فقط همین‌ها را وارد کند.
 */

/** تعداد رکورد در هر صفحه تاریخچه تغییرات مسابقات */
export const COMPETITION_AUDIT_PAGE_SIZE = 10;

/** سقف شناسه در یک درخواست حذف گروهی */
export const COMPETITION_AUDIT_DELETE_LIMIT = 50;

/** تعداد کل صفحات — با ۱۰ رکورد یا کمتر فقط یک صفحه وجود دارد */
export function competitionAuditTotalPages(total: number): number {
  if (!Number.isFinite(total) || total <= 0) return 1;
  return Math.max(1, Math.ceil(total / COMPETITION_AUDIT_PAGE_SIZE));
}

/**
 * ساخت آدرس یک صفحه از تاریخچه تغییرات با حفظ فیلترها/جست‌وجوی فعلی صفحه.
 * تنها پارامتر صفحه‌بندی، `auditPage` است تا با فیلترهای مسابقات تداخل نکند.
 */
export function competitionAuditPageHref(
  basePath: string,
  params: Record<string, string | undefined>,
  page: number
): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (!value) continue;
    if (key === "auditPage" || key === "page") continue;
    search.set(key, value);
  }
  if (page > 1) search.set("auditPage", String(page));
  const query = search.toString();
  return query ? `${basePath}?${query}` : basePath;
}
