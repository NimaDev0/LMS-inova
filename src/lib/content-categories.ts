/**
 * آپدیت ۱۹ — دسته‌بندی جلسات و جزوه‌ها
 *
 * دسته‌بندی آزاد (متن کوتاه) است تا با ساختار فعلی هر دوره سازگار بماند و
 * نیاز به فهرست ثابت و از پیش تعریف‌شده نداشته باشد. مقدار خالی به `null`
 * تبدیل می‌شود تا «بدون دسته‌بندی» یک حالت مشخص باشد.
 */

export const CONTENT_CATEGORY_MAX_LENGTH = 60;

/** متغیر خالی/فاصله‌دار → null، در غیر این صورت متن یکدست‌شده و کوتاه‌شده */
export function normalizeContentCategory(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const cleaned = value.trim().replace(/\s+/g, " ");
  if (!cleaned) return null;
  return cleaned.slice(0, CONTENT_CATEGORY_MAX_LENGTH);
}

/** برچسب نمایشی دسته‌بندی */
export function contentCategoryLabel(value: string | null | undefined): string {
  const normalized = normalizeContentCategory(value);
  return normalized ?? "بدون دسته‌بندی";
}
