import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// ---------- تاریخ شمسی ----------

/**
 * منطقه زمانی واحد نمایش سامانه.
 * همه تاریخ‌ها به وقت تهران نشان داده می‌شوند؛ مستقل از منطقه زمانی
 * سرور یا دستگاه کاربر. قوانین منطقه زمانی از موتور Intl خوانده می‌شود.
 */
export const DISPLAY_TIME_ZONE = "Asia/Tehran";

const jalaliDateFmt = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
  timeZone: DISPLAY_TIME_ZONE,
  year: "numeric",
  month: "long",
  day: "numeric",
});

const jalaliDateTimeFmt = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
  timeZone: DISPLAY_TIME_ZONE,
  year: "numeric",
  month: "long",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export function toDate(value: Date | string | number): Date {
  return value instanceof Date ? value : new Date(value);
}

/** تاریخ شمسی — مثال: ۱۲ آبان ۱۴۰۵ */
export function formatJalaliDate(value: Date | string | number): string {
  return jalaliDateFmt.format(toDate(value));
}

/** تاریخ و ساعت شمسی — مثال: ۱۲ آبان ۱۴۰۵، ۱۴:۳۰ */
export function formatJalaliDateTime(value: Date | string | number): string {
  return jalaliDateTimeFmt.format(toDate(value));
}

// ---------- اعداد و حجم فایل ----------

const numberFmt = new Intl.NumberFormat("fa-IR");

export function faNumber(value: number): string {
  return numberFmt.format(value);
}

export function formatFileSize(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${faNumber(bytes)} بایت`;
  if (bytes < 1024 * 1024) return `${faNumber(Math.round(bytes / 1024))} کیلوبایت`;
  return `${new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 1 }).format(
    bytes / (1024 * 1024)
  )} مگابایت`;
}

// ---------- متن ----------

/** خلاصه متن برای پیش‌نمایش */
export function excerpt(text: string, length = 120): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > length ? `${clean.slice(0, length)}…` : clean;
}

/** تولید رمز عبور قوی و تصادفی (سمت کلاینت یا سرور) */
export function generatePassword(length = 14): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%&*";
  const array = new Uint32Array(length);
  crypto.getRandomValues(array);
  return Array.from(array, (n) => chars[n % chars.length]).join("");
}
