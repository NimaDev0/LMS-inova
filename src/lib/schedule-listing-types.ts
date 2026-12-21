/**
 * «بارگذاری بیشتر» برنامه‌های هفتگی در پنل ادمین
 *
 * این ماژول وابستگی سروری ندارد تا هم لودر Prisma و هم مؤلفه کلاینت بتوانند
 * از ثابت‌ها، شکل پاسخ و توابع کمکی استفاده کنند.
 */
import type { ScheduleView } from "@/lib/schedule";

/** تعداد برنامه در هر بار بارگذاری */
export const SCHEDULE_PAGE_SIZE = 8;

/** سقف شروع مجاز؛ از پرش‌های بزرگ و اسکن بی‌دلیل دیتابیس جلوگیری می‌کند */
export const SCHEDULE_MAX_OFFSET = 100_000;

/** بیشترین طول عبارت جست‌وجوی برنامه‌ها */
export const SCHEDULE_QUERY_MAX_LENGTH = 80;

export type ScheduleStatusFilter = "all" | ScheduleView["status"];

const STATUS_FILTERS: readonly ScheduleStatusFilter[] = [
  "all",
  "ACTIVE",
  "INACTIVE",
  "EXPIRED",
  "UPCOMING",
];

/** یک بازه از برنامه‌های هفتگی به‌همراه شماره شروع بعدی */
export interface ScheduleChunk {
  rows: ScheduleView[];
  total: number;
  /** شروع درخواست بعدی؛ `null` یعنی پایان فهرست */
  nextOffset: number | null;
  error?: string;
}

export interface ScheduleListFilters {
  courseId?: number | null;
  teacherId?: number | null;
  status?: ScheduleStatusFilter;
  q?: string;
}

export function isScheduleStatusFilter(value: unknown): value is ScheduleStatusFilter {
  return typeof value === "string" && (STATUS_FILTERS as readonly string[]).includes(value);
}

/** شروع درخواست معتبر (عدد صحیح نامنفی و محدود) */
export function normalizeScheduleOffset(value: number | undefined): number {
  if (!Number.isInteger(value) || (value ?? 0) < 0) return 0;
  return Math.min(value as number, SCHEDULE_MAX_OFFSET);
}

/** عبارت جست‌وجوی یکدست: بدون فاصله اضافه و با طول محدود */
export function normalizeScheduleQuery(value: string | undefined): string {
  if (typeof value !== "string") return "";
  return value.trim().replace(/\s+/g, " ").slice(0, SCHEDULE_QUERY_MAX_LENGTH);
}

/** شماره شروع بعدی؛ اگر رکوردی نمانده باشد `null` */
export function nextScheduleOffset(offset: number, count: number, total: number): number | null {
  const consumed = offset + count;
  return count > 0 && consumed < total ? consumed : null;
}
