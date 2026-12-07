/**
 * آپدیت ۱۷.۱ — ثابت‌ها و کمک‌کننده‌های مشترک فهرست مدیریت تکالیف
 *
 * این ماژول بدون وابستگی Node است تا هم صفحه سرور و هم فهرست کلاینت از آن
 * استفاده کنند.
 */

/** تعداد تکلیف در هر صفحه — طبق نیاز آپدیت ۱۷.۱ */
export const ASSIGNMENT_PAGE_SIZE = 10;

/** سقف شناسه در یک درخواست حذف گروهی */
export const ASSIGNMENT_DELETE_LIMIT = 50;

export type ManagedAssignmentStatus = "all" | "open" | "upcoming" | "closed" | "archived";

const STATUS_VALUES: ManagedAssignmentStatus[] = [
  "all",
  "open",
  "upcoming",
  "closed",
  "archived",
];

/** وضعیت معتبر از پارامتر آدرس — هر مقدار نامعتبر «همه» می‌شود */
export function parseManagedAssignmentStatus(
  value: string | string[] | undefined
): ManagedAssignmentStatus {
  const raw = Array.isArray(value) ? value[0] : value;
  return STATUS_VALUES.includes(raw as ManagedAssignmentStatus)
    ? (raw as ManagedAssignmentStatus)
    : "all";
}

export interface ManagedAssignmentFilters {
  q: string;
  courseId: string;
  status: ManagedAssignmentStatus;
}

/** تعداد کل صفحات — با ۱۰ تکلیف یا کمتر فقط یک صفحه وجود دارد */
export function assignmentTotalPages(total: number): number {
  if (!Number.isFinite(total) || total <= 0) return 1;
  return Math.max(1, Math.ceil(total / ASSIGNMENT_PAGE_SIZE));
}

/**
 * ساخت آدرس یک صفحه با حفظ کامل فیلترها و جست‌وجوی فعلی.
 * فقط پارامتر `page` هنگام جابه‌جایی تغییر می‌کند.
 */
export function assignmentPageHref(
  basePath: string,
  filters: ManagedAssignmentFilters,
  page: number
): string {
  const search = new URLSearchParams();
  const q = filters.q.trim();
  if (q) search.set("q", q);
  if (filters.courseId) search.set("courseId", filters.courseId);
  if (filters.status !== "all") search.set("status", filters.status);
  if (page > 1) search.set("page", String(page));
  const query = search.toString();
  return query ? `${basePath}?${query}` : basePath;
}
