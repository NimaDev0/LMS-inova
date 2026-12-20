/**
 * آپدیت ۲۰ — «بارگذاری بیشتر» دوره‌ها در سه پنل
 *
 * این ماژول وابستگی سروری ندارد تا هم لودرهای Prisma و هم مؤلفه‌های کلاینت
 * بتوانند از ثابت‌ها و شکل ردیف استفاده کنند (الگوی `admin-people-types`).
 */

/** تعداد دوره در هر بار بارگذاری — طبق نیاز آپدیت ۲۰ */
export const COURSE_PAGE_SIZE = 6;

/** تعداد هنرجو در هر بار بارگذاری در جزئیات دوره (پیش‌فرض ۱۰) */
export const COURSE_STUDENT_PAGE_SIZE = 10;

/** سقف شروع مجاز؛ از پرش‌های بزرگ و اسکن بی‌دلیل دیتابیس جلوگیری می‌کند */
export const COURSE_MAX_OFFSET = 100_000;

/** بیشترین طول عبارت جست‌وجوی دوره */
export const COURSE_QUERY_MAX_LENGTH = 80;

/** ردیف دوره در پنل ادمین و مدرس */
export interface CourseListRow {
  id: number;
  title: string;
  description: string;
  /** کلید ذخیره‌سازی کاور مشترک دوره (برای نمایش در کارت هر سه پنل) */
  coverImage: string | null;
  isActive: boolean;
  sessionCount: number;
  enrollmentCount: number;
  /** کد گروه‌های این دوره (A، A1، ...) برای نمایش کنار عنوان */
  groupCodes: string[];
}

/** ردیف دوره در پنل هنرجو */
export interface StudentCourseListRow {
  id: number;
  title: string;
  description: string;
  coverImage: string | null;
  sessionCount: number;
  /** گروه (ترم) هنرجو در این دوره */
  groupId: number | null;
  groupCode: string | null;
  /** نام مدرس مسئول گروه هنرجو (حداکثر یک نام)؛ null یعنی مدرسی تخصیص نیافته */
  teacherName: string | null;
}

/** یک بازه از فهرست دوره‌ها به‌همراه شماره شروع بعدی */
export interface CourseChunk<T> {
  rows: T[];
  total: number;
  /** شروع درخواست بعدی؛ `null` یعنی پایان فهرست */
  nextOffset: number | null;
  error?: string;
}

/** ردیف هنرجوی ثبت‌نام‌شده در یک دوره (برای جزئیات دوره) */
export interface CourseStudentListRow {
  id: number;
  fullName: string;
  username: string;
  isActive: boolean;
  groupId: number | null;
  groupCode: string | null;
}

export interface CourseStudentChunk {
  rows: CourseStudentListRow[];
  total: number;
  nextOffset: number | null;
  error?: string;
}

/** شروع درخواست معتبر (عدد صحیح نامنفی و محدود) */
export function normalizeCourseOffset(value: number | undefined): number {
  if (!Number.isInteger(value) || (value ?? 0) < 0) return 0;
  return Math.min(value as number, COURSE_MAX_OFFSET);
}

/** عبارت جست‌وجوی یکدست: بدون فاصله اضافه و با طول محدود */
export function normalizeCourseQuery(value: string | undefined): string {
  if (typeof value !== "string") return "";
  return value.trim().replace(/\s+/g, " ").slice(0, COURSE_QUERY_MAX_LENGTH);
}

/** شماره شروع بعدی؛ اگر رکوردی نمانده باشد `null` */
export function nextCourseOffset(offset: number, count: number, total: number): number | null {
  const consumed = offset + count;
  return count > 0 && consumed < total ? consumed : null;
}
