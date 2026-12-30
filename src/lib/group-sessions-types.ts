/**
 * انواع و کمک‌کننده‌های مشترک «جلسات گروه‌محور»
 *
 * این ماژول وابستگی سروری ندارد تا هم لودرهای Prisma و هم مؤلفه‌های کلاینت
 * بتوانند از ثابت‌ها، شکل ردیف و Cursor استفاده کنند.
 */

/** تعداد جلسه در هر بار بارگذاری — طبق نیاز: حداکثر ۶ */
export const GROUP_SESSION_PAGE_SIZE = 6;

/** بیشترین طول مجاز Cursor دریافتی از کلاینت */
export const GROUP_SESSION_CURSOR_MAX_LENGTH = 64;

/** یک گروه در فهرست انتخاب گروه */
export interface SessionGroupRow {
  id: number;
  code: string;
  isActive: boolean;
  sessionCount: number;
  /** در نمای کلی پنل مدرس: دوره و تعداد جزوه‌های گروه */
  courseId?: number;
  courseTitle?: string;
  materialCount?: number;
}

/** ردیف جلسه در فهرست گروه انتخاب‌شده */
export interface GroupSessionRow {
  id: number;
  title: string;
  description: string;
  category: string | null;
  sortOrder: number;
  groupId: number | null;
  materialsCount: number;
  /** تعداد مثبت‌های ثبت‌شده در جلسه حضور این جلسه */
  positiveCount: number;
  createdAt: string;
}

/** یک بازه از جلسات یک گروه به‌همراه Cursor بعدی */
export interface GroupSessionChunk {
  sessions: GroupSessionRow[];
  /** Cursor درخواست بعدی؛ `null` یعنی جلسه دیگری نیست */
  nextCursor: string | null;
  error?: string;
}

/** داده اولیه صفحه گروه: بازه نخست + تعداد کل + دسته‌بندی‌های همان گروه */
export interface GroupSessionInitial extends GroupSessionChunk {
  total: number;
  categories: string[];
}

/** موقعیت آخرین ردیف برای ادامه صفحه‌بندی */
export interface SessionCursor {
  sortOrder: number;
  id: number;
}

/** عدد صحیح مثبت از پارامتر آدرس یا مقدار ورودی */
export function parsePositiveInt(
  value: string | string[] | undefined | null
): number | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

/** ساخت Cursor پایدار از sortOrder و id */
export function encodeSessionCursor(cursor: SessionCursor): string {
  return `${cursor.sortOrder}:${cursor.id}`;
}

/** خواندن و اعتبارسنجی Cursor؛ مقدار نامعتبر `null` می‌شود */
export function decodeSessionCursor(value: unknown): SessionCursor | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > GROUP_SESSION_CURSOR_MAX_LENGTH) return null;
  const match = /^(-?\d{1,9}):(\d{1,9})$/.exec(trimmed);
  if (!match) return null;
  const sortOrder = Number(match[1]);
  const id = Number(match[2]);
  if (!Number.isSafeInteger(sortOrder) || !Number.isSafeInteger(id)) return null;
  if (id <= 0) return null;
  return { sortOrder, id };
}
