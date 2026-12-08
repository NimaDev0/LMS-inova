/**
 * هسته زمان‌بندی مسابقات — توابع خالص و بدون دسترسی به دیتابیس
 *
 * قواعد:
 *  - همه تصمیم‌های زمانی و دسترسی از ساعت سرور گرفته می‌شود؛ ساعت مرورگر فقط نمایش است.
 *  - ذخیره‌سازی زمان در دیتابیس «لحظه UTC» است و نمایش/ورود فرم به وقت Asia/Tehran.
 *  - وضعیت مؤثر مسابقه از ساعت سرور محاسبه می‌شود و به Timer مرورگر وابسته نیست.
 *  - پایان دستی (`endedAt`) پایان مؤثر را جلو می‌اندازد و با پایان خودکار یکی رفتار می‌کند.
 */
import {
  dateToJalaliClock,
  jalaliPartsToTehranDate,
  tehranWallTimeToDate,
  toLatinDigits,
} from "@/lib/jalali";
import type { CurrentUser } from "@/lib/session";

/** منطقه زمانی مرجع سامانه */
export const COMPETITION_TIME_ZONE = "Asia/Tehran";

export type CompetitionPhase =
  | "DRAFT"
  | "SCHEDULED"
  | "ACTIVE"
  | "COMPLETED"
  | "CANCELLED";

export interface CompetitionTimeFields {
  status: string;
  isActive: boolean;
  isArchived: boolean;
  startsAt: Date;
  endsAt: Date;
  /** زمان واقعی پایان (دستی یا خودکار)؛ خالی یعنی پایان بر اساس endsAt */
  endedAt?: Date | null;
}

/** پایان مؤثر مسابقه: زودترین زمان بین پایان تعیین‌شده و پایان دستی */
export function competitionEffectiveEnd(competition: {
  endsAt: Date;
  endedAt?: Date | null;
}): Date {
  const declared = competition.endsAt.getTime();
  if (!competition.endedAt) return competition.endsAt;
  const ended = competition.endedAt.getTime();
  return ended < declared ? competition.endedAt : competition.endsAt;
}

/** آیا مسابقه با «پایان دستی» زودتر از زمان تعیین‌شده بسته شده است؟ */
export function isManuallyEnded(competition: {
  endsAt: Date;
  endedAt?: Date | null;
}): boolean {
  if (!competition.endedAt) return false;
  return competition.endedAt.getTime() < competition.endsAt.getTime();
}

/** وضعیت مؤثر مسابقه بر پایه ساعت سرور */
export function competitionPhase(
  competition: CompetitionTimeFields,
  now: Date = new Date()
): CompetitionPhase {
  if (competition.status === "CANCELLED") return "CANCELLED";
  if (!competition.isActive || competition.status === "DRAFT") return "DRAFT";
  const current = now.getTime();
  // پایان مؤثر (تعیین‌شده یا دستی) بدون ساخت Date اضافی و بدون فراخوانی تابع
  const declaredEnd = competition.endsAt.getTime();
  const manualEnd = competition.endedAt ? competition.endedAt.getTime() : Number.POSITIVE_INFINITY;
  const effectiveEnd = manualEnd < declaredEnd ? manualEnd : declaredEnd;
  // پایان زودتر بررسی می‌شود تا مسابقه‌ای که پایانش گذشته، هرگز «فعال» نمایش داده نشود
  if (current >= effectiveEnd) return "COMPLETED";
  if (current < competition.startsAt.getTime()) return "SCHEDULED";
  return "ACTIVE";
}

/**
 * وضعیت ذخیره‌شده متناظر با وضعیت مؤثر در همین لحظه.
 *
 * - مسابقه منتشرنشده همیشه DRAFT است.
 * - لغو و پایان (دستی یا خودکار) با ویرایش فرم بازنویسی نمی‌شوند.
 * - پیش از شروع SCHEDULED و در بازه برگزاری ACTIVE؛ پایان‌گرفته‌ها را
 *   زمان‌سنج سرور با ثبت `endedAt` نهایی می‌کند.
 */
export function storedCompetitionStatus(
  input: {
    isActive: boolean;
    cancelled?: boolean;
    endedAt?: Date | null;
    startsAt: Date;
    endsAt: Date;
  },
  now: Date = new Date()
): "DRAFT" | "SCHEDULED" | "ACTIVE" | "COMPLETED" | "CANCELLED" {
  if (!input.isActive) return "DRAFT";
  if (input.cancelled) return "CANCELLED";
  if (input.endedAt) return "COMPLETED";
  const current = now.getTime();
  if (current >= input.startsAt.getTime() && current < input.endsAt.getTime()) return "ACTIVE";
  return "SCHEDULED";
}

/** آیا در این لحظه امکان ارسال/جایگزینی پاسخ وجود دارد؟ */
export function isSubmissionOpen(
  competition: CompetitionTimeFields,
  now: Date = new Date()
): boolean {
  return competitionPhase(competition, now) === "ACTIVE";
}

/** دلیل قفل ارسال — برای پیام فارسی به هنرجو */
export function submissionLockReason(
  competition: CompetitionTimeFields,
  now: Date = new Date()
): string | null {
  const phase = competitionPhase(competition, now);
  if (phase === "ACTIVE") return null;
  if (phase === "DRAFT") return "این مسابقه هنوز منتشر نشده است.";
  if (phase === "SCHEDULED") return "زمان شروع مسابقه فرا نرسیده است.";
  if (phase === "COMPLETED") {
    return isManuallyEnded(competition)
      ? "این مسابقه توسط برگزارکننده به پایان رسیده است؛ ارسال پاسخ بسته است."
      : "زمان مسابقه به پایان رسیده است؛ ارسال پاسخ بسته است.";
  }
  return "این مسابقه لغو شده است.";
}

/** آیا نتیجه داوری برای هنرجو قابل مشاهده است؟ */
export function isResultVisible(
  competition: { resultsAt: Date | null },
  now: Date = new Date()
): boolean {
  if (!competition.resultsAt) return true;
  return now.getTime() >= competition.resultsAt.getTime();
}

/** دسترسی مدیریت: ادمین همه، مدرس فقط مسابقات خودش */
export function canManageCompetition(
  user: Pick<CurrentUser, "id" | "role">,
  competition: { organizerId: number | null; createdById?: number | null }
): boolean {
  if (user.role === "ADMIN") return true;
  if (user.role !== "TEACHER") return false;
  return (
    competition.organizerId === user.id ||
    (competition.createdById ?? null) === user.id
  );
}

// ===============================================================
// خواندن ورودی زمان — مستقل از منطقه زمانی سرور و دستگاه کاربر
// ===============================================================

const ZONED_SUFFIX = /(?:Z|[+-]\d{2}:?\d{2})$/i;
const DATE_TIME_PATTERN = /^(\d{4})-(\d{1,2})-(\d{1,2})[T ](\d{1,2}):(\d{2})(?::(\d{2}))?$/;
const DATE_ONLY_PATTERN = /^(\d{4})-(\d{1,2})-(\d{1,2})$/;

function validDateParts(gy: number, gm: number, gd: number): boolean {
  return gy >= 1900 && gy <= 2200 && gm >= 1 && gm <= 12 && gd >= 1 && gd <= 31;
}

/**
 * تبدیل مقدار تاریخ/ساعت فرم مسابقه به لحظه UTC قابل ذخیره.
 *
 * - مقدار دارای منطقه (`Z` یا `±hh:mm`): همان لحظه تفسیر می‌شود (خروجی فرم شمسی).
 * - مقدار بدون منطقه (`YYYY-MM-DDTHH:mm`): ساعت دیواری **تهران** فرض می‌شود،
 *   پس تغییر منطقه زمانی سرور یا دستگاه، زمان مسابقه را جابه‌جا نمی‌کند.
 * - مقدار فقط تاریخ: نیمه‌شب تهران همان روز.
 */
export function parseCompetitionDateTime(value: string): Date | null {
  const raw = toLatinDigits(String(value ?? "").trim());
  if (!raw) return null;

  if (ZONED_SUFFIX.test(raw)) {
    const zoned = new Date(raw);
    return Number.isNaN(zoned.getTime()) ? null : zoned;
  }

  const dateTime = DATE_TIME_PATTERN.exec(raw);
  if (dateTime) {
    const gy = Number(dateTime[1]);
    const gm = Number(dateTime[2]);
    const gd = Number(dateTime[3]);
    const hour = Number(dateTime[4]);
    const minute = Number(dateTime[5]);
    const second = Number(dateTime[6] ?? 0);
    if (!validDateParts(gy, gm, gd) || hour > 23 || minute > 59 || second > 59) return null;
    return tehranWallTimeToDate(gy, gm, gd, hour, minute, second);
  }

  const dateOnly = DATE_ONLY_PATTERN.exec(raw);
  if (dateOnly) {
    const gy = Number(dateOnly[1]);
    const gm = Number(dateOnly[2]);
    const gd = Number(dateOnly[3]);
    if (!validDateParts(gy, gm, gd)) return null;
    return tehranWallTimeToDate(gy, gm, gd, 0, 0, 0);
  }

  const fallback = new Date(raw);
  return Number.isNaN(fallback.getTime()) ? null : fallback;
}

// ===============================================================
// شمارش معکوس — فقط نمایش؛ اعتبارسنجی همیشه در سرور
// ===============================================================

/** اختلاف ساعت سرور با ساعت دستگاه در لحظه رندر (میلی‌ثانیه) */
export function serverClockOffsetMs(serverNowIso: string, deviceNowMs: number): number {
  const server = new Date(serverNowIso).getTime();
  if (Number.isNaN(server)) return 0;
  return server - deviceNowMs;
}

/**
 * زمان باقی‌مانده تا هدف بر پایه ساعت **سرور**:
 * لحظه فعلی سرور ≈ ساعت دستگاه + اختلاف محاسبه‌شده در رندر.
 */
export function countdownRemainingMs(
  targetIso: string,
  offsetMs: number,
  deviceNowMs: number
): number {
  const target = new Date(targetIso).getTime();
  if (Number.isNaN(target)) return 0;
  return target - (deviceNowMs + offsetMs);
}

// ===============================================================
// بازه پیش‌فرض ساخت مسابقه
// ===============================================================

/**
 * شروع «ساعت کامل بعدی به وقت تهران» و پایان ۲ ساعت بعد.
 * جلوگیری از پیش‌فرض گذشته (امروز ۰۹:۰۰) که مسابقه تازه‌ساخته‌شده را
 * بلافاصله پایان‌یافته/شروع‌شده نشان می‌داد.
 */
export function defaultCompetitionWindow(now: Date = new Date()): {
  startsAt: Date;
  endsAt: Date;
} {
  const nextHour = dateToJalaliClock(new Date(now.getTime() + 60 * 60_000));
  const rounded = jalaliPartsToTehranDate(
    { jy: nextHour.jy, jm: nextHour.jm, jd: nextHour.jd },
    nextHour.hour,
    0
  );
  const startsAt =
    rounded.getTime() <= now.getTime() ? new Date(rounded.getTime() + 3600_000) : rounded;
  return { startsAt, endsAt: new Date(startsAt.getTime() + 2 * 3600_000) };
}
