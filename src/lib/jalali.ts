/**
 * آپدیت ۰۷ — ابزارهای تقویم شمسی و منطقه زمانی سامانه
 *
 * منطقه زمانی واحد سامانه: Asia/Tehran (UTC+03:30 بدون ساعت تابستانی)
 * تاریخ اعتبار برنامه‌ها به‌صورت «ابتدای روز شمسی معادل، در UTC» ذخیره می‌شود
 * تا ذخیره‌سازی استاندارد باشد و در نمایش به وقت تهران جابه‌جا نشود.
 */

export const ACADEMY_TIME_ZONE = "Asia/Tehran";

const MONTH_NAMES = [
  "فروردین",
  "اردیبهشت",
  "خرداد",
  "تیر",
  "مرداد",
  "شهریور",
  "مهر",
  "آبان",
  "آذر",
  "دی",
  "بهمن",
  "اسفند",
] as const;

/** نام روزهای هفته از شنبه تا جمعه — اندیس ۰ = شنبه */
export const WEEKDAY_NAMES = [
  "شنبه",
  "یکشنبه",
  "دوشنبه",
  "سه‌شنبه",
  "چهارشنبه",
  "پنجشنبه",
  "جمعه",
] as const;

export const WEEKDAY_SHORT_NAMES = ["ش", "ی", "د", "س", "چ", "پ", "ج"] as const;

export function jalaliMonthName(month: number): string {
  return MONTH_NAMES[month - 1] ?? "";
}

function div(a: number, b: number): number {
  return Math.trunc(a / b);
}

function mod(a: number, b: number): number {
  return a - Math.trunc(a / b) * b;
}

/** تبدیل شمسی به میلادی */
export function jalaliToGregorian(
  jy: number,
  jm: number,
  jd: number
): { gy: number; gm: number; gd: number } {
  let year = jy + 1595;
  let days =
    -355668 +
    365 * year +
    div(year, 33) * 8 +
    div(mod(year, 33) + 3, 4) +
    jd +
    (jm < 7 ? (jm - 1) * 31 : (jm - 7) * 30 + 186);

  let gy = 400 * div(days, 146097);
  days %= 146097;
  if (days > 36524) {
    gy += 100 * div(--days, 36524);
    days %= 36524;
    if (days >= 365) days += 1;
  }
  gy += 4 * div(days, 1461);
  days %= 1461;
  if (days > 365) {
    gy += div(days - 1, 365);
    days = (days - 1) % 365;
  }
  let gd = days + 1;
  const isLeap = (gy % 4 === 0 && gy % 100 !== 0) || gy % 400 === 0;
  const monthLengths = [
    0,
    31,
    isLeap ? 29 : 28,
    31,
    30,
    31,
    30,
    31,
    31,
    30,
    31,
    30,
    31,
  ];
  let gm = 0;
  for (gm = 1; gm <= 12; gm += 1) {
    if (gd <= monthLengths[gm]) break;
    gd -= monthLengths[gm];
  }
  return { gy, gm, gd };
}

/** تبدیل میلادی به شمسی */
export function gregorianToJalali(
  gy: number,
  gm: number,
  gd: number
): { jy: number; jm: number; jd: number } {
  const gDaysInMonth = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
  const gy2 = gm > 2 ? gy + 1 : gy;
  let days =
    355666 +
    365 * gy +
    div(gy2 + 3, 4) -
    div(gy2 + 99, 100) +
    div(gy2 + 399, 400) +
    gd +
    gDaysInMonth[gm - 1];

  let jy = -1595 + 33 * div(days, 12053);
  days %= 12053;
  jy += 4 * div(days, 1461);
  days %= 1461;
  if (days > 365) {
    jy += div(days - 1, 365);
    days = (days - 1) % 365;
  }
  let jm: number;
  let jd: number;
  if (days < 186) {
    jm = 1 + div(days, 31);
    jd = 1 + mod(days, 31);
  } else {
    jm = 7 + div(days - 186, 30);
    jd = 1 + mod(days - 186, 30);
  }
  return { jy, jm, jd };
}

/** تعداد روزهای یک ماه شمسی (با بررسی کبیسه) */
export function jalaliMonthLength(jy: number, jm: number): number {
  if (jm <= 6) return 31;
  if (jm <= 11) return 30;
  const start = jalaliToGregorian(jy, 12, 1);
  const nextYear = jalaliToGregorian(jy + 1, 1, 1);
  const startMs = Date.UTC(start.gy, start.gm - 1, start.gd);
  const nextMs = Date.UTC(nextYear.gy, nextYear.gm - 1, nextYear.gd);
  return Math.round((nextMs - startMs) / 86_400_000);
}

/** تبدیل ارقام فارسی/عربی به لاتین */
export function toLatinDigits(value: string): string {
  return value
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
}

/** نمایش عدد با ارقام فارسی */
export function faDigits(value: number | string): string {
  return String(value).replace(/[0-9]/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);
}

function isValidJalaliParts(jy: number, jm: number, jd: number): boolean {
  if (!Number.isInteger(jy) || !Number.isInteger(jm) || !Number.isInteger(jd)) return false;
  if (jy < 1200 || jy > 1700) return false;
  if (jm < 1 || jm > 12) return false;
  return jd >= 1 && jd <= jalaliMonthLength(jy, jm);
}

export interface JalaliParts {
  jy: number;
  jm: number;
  jd: number;
}

/** خواندن رشته تاریخ شمسی (YYYY-MM-DD یا YYYY/MM/DD) و اعتبارسنجی واقعی */
export function parseJalaliParts(value: string): JalaliParts | null {
  const normalized = toLatinDigits(value.trim()).replace(/\//g, "-");
  const match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(normalized);
  if (!match) return null;
  const jy = Number(match[1]);
  const jm = Number(match[2]);
  const jd = Number(match[3]);
  if (!isValidJalaliParts(jy, jm, jd)) return null;
  return { jy, jm, jd };
}

/**
 * تبدیل تاریخ شمسی به تاریخ ذخیره‌سازی: UTC midnight همان روز میلادی.
 * مثال: ۱۴۰۵-۰۹-۱۰ → 2026-12-01T00:00:00.000Z
 */
export function jalaliStringToStorageDate(value: string): Date | null {
  const parts = parseJalaliParts(value);
  if (!parts) return null;
  const g = jalaliToGregorian(parts.jy, parts.jm, parts.jd);
  return new Date(Date.UTC(g.gy, g.gm - 1, g.gd));
}

/** تاریخ ذخیره‌سازی → رشته لاتین YYYY-MM-DD شمسی (برای مقداردهی فرم) */
export function storageDateToJalaliString(value: Date): string {
  const g = { gy: value.getUTCFullYear(), gm: value.getUTCMonth() + 1, gd: value.getUTCDate() };
  const j = gregorianToJalali(g.gy, g.gm, g.gd);
  return `${j.jy}-${String(j.jm).padStart(2, "0")}-${String(j.jd).padStart(2, "0")}`;
}

/** نمایش شمسی کوتاه: ۱۴۰۵/۰۹/۱۰ */
export function formatJalaliNumeric(value: Date): string {
  const { jy, jm, jd } = storageDateToJalaliParts(value);
  return faDigits(`${jy}/${String(jm).padStart(2, "0")}/${String(jd).padStart(2, "0")}`);
}

function storageDateToJalaliParts(value: Date): JalaliParts {
  return gregorianToJalali(value.getUTCFullYear(), value.getUTCMonth() + 1, value.getUTCDate());
}

/** نمایش شمسی بلند: ۱۰ آذر ۱۴۰۵ */
export function formatJalaliLong(value: Date): string {
  const { jy, jm, jd } = storageDateToJalaliParts(value);
  return `${faDigits(jd)} ${jalaliMonthName(jm)} ${faDigits(jy)}`;
}

/** تاریخ و روز امروز به وقت تهران */
export function todayInAcademy(): { parts: JalaliParts; weekday: number; storageDate: Date } {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: ACADEMY_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
  });
  const map: Record<string, number> = {
    Sat: 0,
    Sun: 1,
    Mon: 2,
    Tue: 3,
    Wed: 4,
    Thu: 5,
    Fri: 6,
  };
  const parts = formatter.formatToParts(new Date());
  const gy = Number(parts.find((p) => p.type === "year")?.value ?? 0);
  const gm = Number(parts.find((p) => p.type === "month")?.value ?? 1);
  const gd = Number(parts.find((p) => p.type === "day")?.value ?? 1);
  const weekdayLabel = parts.find((p) => p.type === "weekday")?.value ?? "Sat";
  const jalali = gregorianToJalali(gy, gm, gd);
  return {
    parts: jalali,
    weekday: map[weekdayLabel] ?? 0,
    storageDate: new Date(Date.UTC(gy, gm - 1, gd)),
  };
}

/** برچسب تاریخ اعتبار بازه — ۱۰ آذر تا ۲۵ اسفند ۱۴۰۵ */
export function formatJalaliRange(from: Date, to: Date): string {
  return `${formatJalaliLong(from)} تا ${formatJalaliLong(to)}`;
}

/** ۱۴:۳۰ از دقیقه‌های نیمه‌شب */
export function formatClock(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return faDigits(`${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`);
}

/** HH:MM لاتین برای مقدار input[type=time] — ورودی می‌تواند ۱۰:۰۰ هم باشد */
export function minutesToTimeInput(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** خواندن HH:MM (با ارقام فارسی) به دقیقه */
export function timeInputToMinutes(value: string): number | null {
  const normalized = toLatinDigits(value.trim());
  const match = /^(\d{1,2}):(\d{2})$/.exec(normalized);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

// ===============================================================
// آپدیت ۰۹ — منطقه زمانی تهران (Asia/Tehran)
//
// قوانین منطقه زمانی از موتور Intl مرورگر/Node خوانده می‌شود؛ هیچ اختلاف
// ثابتی مثل UTC+3:30 در محاسبات استفاده نمی‌شود تا تغییرات احتمالی قوانین
// (ساعت تابستانی گذشته یا آینده) درست اعمال شود.
// ===============================================================

const TEHRAN_PARTS_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: ACADEMY_TIME_ZONE,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

export interface TehranParts {
  gy: number;
  gm: number;
  gd: number;
  hour: number;
  minute: number;
  second: number;
}

/** اجزای تاریخ/ساعت میلادی در منطقه زمانی تهران (مستقل از منطقه دستگاه) */
export function dateToTehranParts(value: Date): TehranParts {
  const parts = TEHRAN_PARTS_FORMATTER.formatToParts(value);
  const read = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return {
    gy: read("year"),
    gm: read("month"),
    gd: read("day"),
    hour: read("hour") % 24,
    minute: read("minute"),
    second: read("second"),
  };
}

/** اختلاف ساعت تهران با UTC در همان لحظه (میلی‌ثانیه) */
export function tehranOffsetMs(value: Date): number {
  const p = dateToTehranParts(value);
  const asUtc = Date.UTC(p.gy, p.gm - 1, p.gd, p.hour, p.minute, p.second);
  const truncated = Math.floor(value.getTime() / 1000) * 1000;
  return asUtc - truncated;
}

/**
 * ساخت لحظه UTC از ساعت دیواری تهران.
 * مثال: ۱۴۰۵-۰۹-۰۸ ۱۹:۳۰ تهران → همان لحظه واقعی برای ذخیره در دیتابیس.
 */
export function tehranWallTimeToDate(
  gy: number,
  gm: number,
  gd: number,
  hour = 0,
  minute = 0,
  second = 0
): Date {
  const wallAsUtc = Date.UTC(gy, gm - 1, gd, hour, minute, second);
  const firstGuess = wallAsUtc - tehranOffsetMs(new Date(wallAsUtc));
  const secondGuess = wallAsUtc - tehranOffsetMs(new Date(firstGuess));
  return new Date(secondGuess);
}

/** تاریخ شمسی + ساعت دیواری تهران → لحظه UTC قابل ذخیره */
export function jalaliPartsToTehranDate(
  parts: JalaliParts,
  hour = 0,
  minute = 0
): Date {
  const g = jalaliToGregorian(parts.jy, parts.jm, parts.jd);
  return tehranWallTimeToDate(g.gy, g.gm, g.gd, hour, minute);
}

/** اجزای شمسی و ساعت دیواری تهران برای مقداردهی فرم‌ها */
export function dateToJalaliClock(value: Date): JalaliParts & { hour: number; minute: number } {
  const tehran = dateToTehranParts(value);
  const jalali = gregorianToJalali(tehran.gy, tehran.gm, tehran.gd);
  return { ...jalali, hour: tehran.hour, minute: tehran.minute };
}

/** نمایش ترکیبی تاریخ و ساعت به وقت تهران — ۱۴۰۵/۰۹/۰۸ — ۱۹:۳۰ */
export function formatTehranJalaliDateTime(value: Date): string {
  const { jy, jm, jd, hour, minute } = dateToJalaliClock(value);
  const date = faDigits(`${jy}/${String(jm).padStart(2, "0")}/${String(jd).padStart(2, "0")}`);
  const clock = faDigits(`${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`);
  return `${date} — ${clock}`;
}

/** ابتدای روز تهران (۰۰:۰۰) برای یک تاریخ ذخیره‌سازی */
export function startOfTehranDay(value: Date): Date {
  const t = dateToTehranParts(value);
  return tehranWallTimeToDate(t.gy, t.gm, t.gd, 0, 0, 0);
}

/** پایان روز تهران (۲۳:۵۹:۵۹.۹۹۹) برای یک تاریخ ذخیره‌سازی */
export function endOfTehranDay(value: Date): Date {
  const t = dateToTehranParts(value);
  return new Date(tehranWallTimeToDate(t.gy, t.gm, t.gd, 23, 59, 59).getTime() + 999);
}

/**
 * خواندن ورودی فیلتر تاریخ — هم تاریخ شمسی (۱۴۰۵-۰۹-۰۸) و هم میلادی YYYY-MM-DD.
 * مقدار بازگشتی «تاریخ ذخیره‌سازی» (ابتدای روز میلادی در UTC) است.
 */
export function parseDateFilterValue(value: string): Date | null {
  const raw = toLatinDigits(value.trim());
  if (!raw) return null;
  const jalali = jalaliStringToStorageDate(raw);
  if (jalali) return jalali;
  const gregorian = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(raw.replace(/\//g, "-"));
  if (!gregorian) return null;
  const gy = Number(gregorian[1]);
  const gm = Number(gregorian[2]);
  const gd = Number(gregorian[3]);
  if (gm < 1 || gm > 12 || gd < 1 || gd > 31) return null;
  return new Date(Date.UTC(gy, gm - 1, gd));
}
