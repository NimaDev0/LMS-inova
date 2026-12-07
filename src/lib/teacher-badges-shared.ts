/**
 * بهینه‌سازی «آخرین نشان‌های کسب‌شده» پنل مدرس — ثابت‌های مشترک سرور/کلاینت
 *
 * این فایل هیچ وابستگی سمت Node ندارد تا کامپوننت کلاینت هم فقط همین‌ها را وارد کند.
 * صفحه‌بندی همیشه سمت سرور است؛ این ماژول فقط اندازه صفحه و آدرس صفحات را می‌سازد.
 */

/** حداکثر نشان در هر صفحه — طبق نیاز این اصلاحیه */
export const TEACHER_BADGE_PAGE_SIZE = 10;

/** سقف شناسه در یک درخواست حذف گروهی */
export const TEACHER_BADGE_DELETE_LIMIT = 50;

/** تعداد کل صفحات — با ۱۰ مورد یا کمتر فقط یک صفحه وجود دارد */
export function teacherBadgeTotalPages(total: number): number {
  if (!Number.isFinite(total) || total <= 0) return 1;
  return Math.max(1, Math.ceil(total / TEACHER_BADGE_PAGE_SIZE));
}

/** آدرس یک صفحه از فهرست نشان‌ها */
export function teacherBadgePageHref(basePath: string, page: number): string {
  return page > 1 ? `${basePath}?page=${page}` : basePath;
}
