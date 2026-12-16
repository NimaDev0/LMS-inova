/**
 * انواع و کمک‌کننده‌های مشترک «جزوه‌های گروه‌محور»
 *
 * جزوه (Material) مستقیماً groupId ندارد و از طریق session به گروه وصل است.
 * این ماژول وابستگی سروری ندارد تا لودرها و مؤلفه‌های کلاینت هر دو از آن
 * استفاده کنند.
 */

/** تعداد جزوه در هر بار بارگذاری — حداکثر ۶ مورد */
export const GROUP_HANDOUT_PAGE_SIZE = 6;

/** بیشترین طول مجاز Cursor دریافتی از کلاینت */
export const GROUP_HANDOUT_CURSOR_MAX_LENGTH = 64;

/** یک جزوه/ویدیو در فهرست جزوه‌های گروه */
export interface GroupHandoutRow {
  id: number;
  sessionId: number;
  sessionTitle: string;
  sessionSortOrder: number;
  title: string;
  description: string;
  category: string | null;
  type: string;
  originalFileName: string | null;
  externalUrl: string | null;
  fileSize: number | null;
  mimeType: string | null;
  createdAt: string;
}

/** یک بازه از جزوه‌های یک گروه به‌همراه Cursor بعدی */
export interface GroupHandoutChunk {
  handouts: GroupHandoutRow[];
  /** Cursor درخواست بعدی؛ `null` یعنی مورد دیگری نیست */
  nextCursor: string | null;
  error?: string;
}

/** گزینه جلسه برای انتخاب هنگام افزودن جزوه (فقط شناسه و عنوان) */
export interface GroupHandoutSessionOption {
  id: number;
  title: string;
  sortOrder: number;
}

/** داده اولیه جزوه‌های گروه: بازه نخست + تعداد کل + گزینه‌های جلسه */
export interface GroupHandoutInitial extends GroupHandoutChunk {
  total: number;
  sessions: GroupHandoutSessionOption[];
}

/** موقعیت آخرین ردیف برای ادامه صفحه‌بندی پایدار */
export interface HandoutCursor {
  sessionSortOrder: number;
  sessionId: number;
  materialId: number;
}

/** ساخت Cursor پایدار از (sortOrder جلسه، شناسه جلسه، شناسه جزوه) */
export function encodeHandoutCursor(cursor: HandoutCursor): string {
  return `${cursor.sessionSortOrder}:${cursor.sessionId}:${cursor.materialId}`;
}

/** خواندن و اعتبارسنجی Cursor؛ مقدار نامعتبر `null` می‌شود */
export function decodeHandoutCursor(value: unknown): HandoutCursor | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > GROUP_HANDOUT_CURSOR_MAX_LENGTH) return null;
  const match = /^(-?\d{1,9}):(\d{1,9}):(\d{1,9})$/.exec(trimmed);
  if (!match) return null;
  const sessionSortOrder = Number(match[1]);
  const sessionId = Number(match[2]);
  const materialId = Number(match[3]);
  if (
    !Number.isSafeInteger(sessionSortOrder) ||
    !Number.isSafeInteger(sessionId) ||
    !Number.isSafeInteger(materialId)
  ) {
    return null;
  }
  if (sessionId <= 0 || materialId <= 0) return null;
  return { sessionSortOrder, sessionId, materialId };
}
