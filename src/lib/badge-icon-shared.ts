/**
 * آپدیت ۱۷ — آیکون Badge: بخش مشترک سرور/کلاینت (بدون وابستگی Node)
 *
 * دو منبع آیکون:
 *   ۱) مجموعه آیکون‌های داخلی سامانه (preset) که فقط یک کلید متنی ذخیره می‌کند.
 *   ۲) فایل اختصاصی PNG/WebP که در فضای امن ذخیره و از Route کنترل‌شده ارائه
 *      می‌شود. SVG به‌دلیل نبود Sanitization امن در معماری فعلی پذیرفته نمی‌شود.
 */

/** آیکون‌های آماده سیستم — کلید ← برچسب فارسی */
export const BADGE_ICON_PRESETS = {
  award: "نشان",
  trophy: "جام",
  crown: "تاج",
  medal: "مدال",
  star: "ستاره",
  sparkles: "درخشش",
  flame: "شعله",
  target: "هدف",
  rocket: "موشک",
  gem: "الماس",
  shield: "سپر",
  zap: "انرژی",
  "graduation-cap": "کلاه دانش‌آموختگی",
  "book-open": "کتاب باز",
  brain: "مغز",
  lightbulb: "ایده",
} as const;

export type BadgeIconPreset = keyof typeof BADGE_ICON_PRESETS;

export function isBadgeIconPreset(value: string): value is BadgeIconPreset {
  return Object.prototype.hasOwnProperty.call(BADGE_ICON_PRESETS, value);
}

/** فرمت‌های مجاز آپلود و متن راهنما */
export const BADGE_ICON_ACCEPT = "image/png,image/webp";
export const BADGE_ICON_FORMATS_LABEL = "PNG یا WebP";

/**
 * آدرس آیکون اختصاصی — نسخه در آدرس قرار می‌گیرد تا با تغییر آیکون، مرورگر
 * نسخه تازه را بگیرد و در غیر این صورت از کش استفاده کند (بدون درخواست تکراری).
 */
export function badgeIconSrc(
  badgeId: number,
  iconKey: string | null | undefined
): string | null {
  if (!iconKey) return null;
  const fileName = iconKey.split("/").pop() ?? "";
  const version = fileName.replace(/[^a-zA-Z0-9]/g, "").slice(-12) || "1";
  return `/api/badge-icons/${badgeId}?v=${version}`;
}
