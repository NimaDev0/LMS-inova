/**
 * آپدیت ۱۷ — ثابت‌ها و کمک‌کننده‌های مشترک «تاریخچه تکالیف»
 *
 * رکورد تاریخچه یک ردیف Audit Log با `entityType = "Assignment"` است؛ یعنی فقط
 * سابقهٔ تغییرات تکلیف، نه خود تکلیف/پاسخ/نمره. حذف این ردیف هیچ دادهٔ آموزشی
 * را حذف نمی‌کند و هیچ رابطه‌ای Cascade نمی‌شود.
 *
 * این ماژول بدون وابستگی Node است تا هم صفحه سرور و هم پنل کلاینت از آن
 * استفاده کنند.
 */

/** تعداد رکورد در هر صفحه — طبق نیاز آپدیت ۱۷ */
export const ASSIGNMENT_HISTORY_PAGE_SIZE = 10;

/** سقف شناسه در یک درخواست حذف گروهی */
export const ASSIGNMENT_HISTORY_DELETE_LIMIT = 50;

/** برچسب فارسی عملیات‌های تاریخچه تکلیف */
export const ASSIGNMENT_HISTORY_ACTIONS: Record<string, string> = {
  ASSIGNMENT_CREATED: "ایجاد تکلیف",
  ASSIGNMENT_UPDATED: "ویرایش تکلیف",
  ASSIGNMENT_ACTIVATED: "فعال‌سازی تکلیف",
  ASSIGNMENT_DEACTIVATED: "غیرفعال‌سازی تکلیف",
  ASSIGNMENT_ARCHIVED: "آرشیو تکلیف",
  ASSIGNMENT_RESTORED: "بازیابی تکلیف",
  ASSIGNMENT_SCORES_EXCLUDED: "خروج امتیازها از محاسبه",
  ASSIGNMENT_SCORES_RESTORED: "بازگشت امتیازها به محاسبه",
  ASSIGNMENT_ATTACHMENT_DELETED: "حذف فایل راهنمای تکلیف",
};

/** فهرست مجاز فیلتر عملیات (همان کلیدهای برچسب‌دار) */
export const ASSIGNMENT_HISTORY_ACTION_KEYS = Object.keys(ASSIGNMENT_HISTORY_ACTIONS);

export interface AssignmentHistoryFilters {
  q?: string;
  action?: string;
  /** شناسه دوره؛ null یعنی همه دوره‌ها */
  courseId?: number | null;
  page?: number;
}

/** تعداد کل صفحات — با ۱۰ رکورد یا کمتر فقط یک صفحه وجود دارد */
export function assignmentHistoryTotalPages(total: number): number {
  if (!Number.isFinite(total) || total <= 0) return 1;
  return Math.max(1, Math.ceil(total / ASSIGNMENT_HISTORY_PAGE_SIZE));
}

/**
 * ساخت آدرس یک صفحه با حفظ کامل فیلترها و جست‌وجوی فعلی.
 * فقط پارامتر صفحه هنگام جابه‌جایی تغییر می‌کند.
 */
/** خلاصهٔ خوانای جزئیات رکورد (JSON ذخیره‌شده در Audit Log) برای نمایش */
export function assignmentHistoryDetails(details: string): string {
  const raw = (details ?? "").trim();
  if (!raw) return "";
  if (!raw.startsWith("{")) return raw.slice(0, 160);
  try {
    const obj = JSON.parse(raw) as Record<string, unknown>;
    const preferred = ["title", "reason", "note", "code", "count", "path", "fileName"];
    const parts: string[] = [];
    for (const key of preferred) {
      const value = obj[key];
      if (typeof value === "string" || typeof value === "number") {
        parts.push(String(value));
      }
    }
    const label = parts.join(" — ");
    return (label || raw).slice(0, 160);
  } catch {
    return raw.slice(0, 160);
  }
}

export function assignmentHistoryHref(
  basePath: string,
  filters: AssignmentHistoryFilters
): string {
  const search = new URLSearchParams();
  const q = filters.q?.trim();
  if (q) search.set("q", q);
  if (filters.action) search.set("action", filters.action);
  if (filters.courseId) search.set("courseId", String(filters.courseId));
  if (filters.page && filters.page > 1) search.set("page", String(filters.page));
  const query = search.toString();
  return query ? `${basePath}?${query}` : basePath;
}
