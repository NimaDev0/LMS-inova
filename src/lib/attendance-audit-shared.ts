/**
 * آپدیت ۱۷.۱ — ثابت‌ها و کمک‌کننده‌های مشترک Audit Log حضور و غیاب
 *
 * این ماژول هیچ وابستگی سمت Node ندارد تا هم صفحه سرور و هم پنل کلاینت از آن
 * استفاده کنند.
 *
 * رکورد Audit Log حضور، یک ردیف مستقل در جدول `AttendanceAuditLog` است؛ هیچ
 * رابطه‌ای با `AttendanceRecord` (وضعیت اصلی هنرجو) ندارد. حذف آن فقط همان
 * ردیف سابقه را پاک می‌کند و وضعیت حضور، جلسه و هنرجو دست‌نخورده می‌ماند.
 */

/** تعداد رکورد در هر صفحه — طبق نیاز آپدیت ۱۷.۱ */
export const ATTENDANCE_AUDIT_PAGE_SIZE = 10;

/** سقف شناسه در یک درخواست حذف گروهی */
export const ATTENDANCE_AUDIT_DELETE_LIMIT = 50;

/** برچسب فارسی عملیات‌های Audit Log حضور و غیاب */
export const ATTENDANCE_AUDIT_ACTION_LABELS: Record<string, string> = {
  SESSION_STARTED: "شروع جلسه",
  SESSION_ENDED_MANUAL: "پایان دستی جلسه",
  SESSION_ENDED_AUTOMATIC: "پایان خودکار جلسه",
  QR_ROTATED: "تولید QR جدید",
  RECORD_CHANGED: "تغییر وضعیت هنرجو",
  RECORD_CREATED_BY_QR: "ثبت حضور با QR",
  SETTINGS_CHANGED: "تغییر تنظیمات",
};

export interface AttendanceAuditFilters {
  /** جست‌وجو در سابقه تغییرات (نام هنرجو/کاربر/توضیح) */
  aq?: string;
  courseId?: string;
  sessionId?: string;
  status?: string;
}

/** تعداد کل صفحات — با ۱۰ رکورد یا کمتر فقط یک صفحه وجود دارد */
export function attendanceAuditTotalPages(total: number): number {
  if (!Number.isFinite(total) || total <= 0) return 1;
  return Math.max(1, Math.ceil(total / ATTENDANCE_AUDIT_PAGE_SIZE));
}

/**
 * ساخت آدرس یک صفحه Audit Log با حفظ کامل فیلترها و جست‌وجوی فعلی.
 * فقط پارامتر `auditPage` هنگام جابه‌جایی تغییر می‌کند.
 */
export function attendanceAuditHref(
  basePath: string,
  filters: AttendanceAuditFilters,
  page: number
): string {
  const search = new URLSearchParams();
  const aq = filters.aq?.trim();
  if (aq) search.set("aq", aq);
  if (filters.courseId) search.set("courseId", filters.courseId);
  if (filters.sessionId) search.set("sessionId", filters.sessionId);
  if (filters.status) search.set("status", filters.status);
  if (page > 1) search.set("auditPage", String(page));
  const query = search.toString();
  return query ? `${basePath}?${query}` : basePath;
}
