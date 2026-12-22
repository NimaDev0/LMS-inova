/**
 * آدرس کنترل‌شده کاور دوره — بدون وابستگی سمت سرور
 * تا در کامپوننت‌های سرور و کلاینت قابل استفاده باشد.
 *
 * پارامتر v از انتهای کلید ذخیره‌سازی ساخته می‌شود؛ با هر بار تغییر کاور،
 * کلید عوض می‌شود و مرورگر نسخه تازه را می‌گیرد (جلوگیری از نمایش کاور قبلی و
 * اجازه کش طولانی‌مدت).
 */
export function coverSrc(
  courseId: number,
  coverImage: string | null | undefined
): string | null {
  if (!coverImage) return null;
  return `/api/covers/${courseId}?v=${encodeURIComponent(coverImage.slice(-12))}`;
}

/** نسخه‌های بهینه هم‌اندازه کارت‌ها — مرورگر متناسب با اندازه نمایش انتخاب می‌کند */
export const COVER_WIDTHS = [480, 960, 1280] as const;

export function coverSrcSet(
  courseId: number,
  coverImage: string | null | undefined
): string | null {
  if (!coverImage) return null;
  const v = encodeURIComponent(coverImage.slice(-12));
  return COVER_WIDTHS.map((w) => `/api/covers/${courseId}?v=${v}&w=${w} ${w}w`).join(", ");
}

/** اندازه پیش‌فرض نمایش در کارت‌های سه‌ستونی/دو‌ستونی/تک‌ستونه */
export const COVER_DEFAULT_SIZES =
  "(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw";
