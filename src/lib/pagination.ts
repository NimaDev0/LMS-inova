/**
 * آپدیت ۱۸ — کمک‌کننده‌های صفحه‌بندی سمت سرور
 *
 * هیچ داده‌ای در کلاینت صفحه‌بندی نمی‌شود؛ این ماژول فقط شماره صفحه را
 * اعتبارسنجی می‌کند و آدرس صفحه‌ها را با حفظ کامل فیلترها می‌سازد.
 */

/** شماره صفحه معتبر از پارامتر آدرس — هر مقدار نامعتبر «۱» می‌شود */
export function parseServerPage(value: string | string[] | undefined): number {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw) return 1;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 1_000_000) return 1;
  return parsed;
}

/** محدودکردن صفحه به بازه معتبر (اگر صفحه جاری خالی شد) */
export function clampServerPage(page: number, totalPages: number): number {
  if (!Number.isFinite(page) || page < 1) return 1;
  return Math.min(Math.trunc(page), Math.max(1, totalPages));
}

/** تعداد کل صفحات برای اندازه صفحه مشخص */
export function serverTotalPages(total: number, pageSize: number): number {
  if (!Number.isFinite(total) || total <= 0) return 1;
  return Math.max(1, Math.ceil(total / pageSize));
}

/**
 * ساخت آدرس یک صفحه با حفظ کامل فیلترها و جست‌وجوی فعلی.
 * فقط پارامتر همان صفحه تغییر می‌کند؛ مقادیر خالی حذف می‌شوند.
 */
export function serverPageHref(
  basePath: string,
  params: Record<string, string | undefined | null>,
  page: number,
  pageParam = "page"
): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    const trimmed = typeof value === "string" ? value.trim() : "";
    if (trimmed) search.set(key, trimmed);
  }
  if (page > 1) search.set(pageParam, String(page));
  const query = search.toString();
  return query ? `${basePath}?${query}` : basePath;
}
