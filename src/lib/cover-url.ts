/**
 * آدرس کنترل‌شده کاور دوره — بدون وابستگی سمت سرور
 * تا در کامپوننت‌های سرور و کلاینت قابل استفاده باشد.
 *
 * پارامتر v از انتهای کلید ذخیره‌سازی ساخته می‌شود؛ با هر بار تغییر کاور،
 * کلید عوض می‌شود و مرورگر نسخه تازه را می‌گیرد (جلوگیری از نمایش کاور قبلی).
 */
export function coverSrc(
  courseId: number,
  coverImage: string | null | undefined
): string | null {
  if (!coverImage) return null;
  return `/api/covers/${courseId}?v=${encodeURIComponent(coverImage.slice(-12))}`;
}
