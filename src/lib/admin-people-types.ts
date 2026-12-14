/**
 * آپدیت ۱۹ — «بارگذاری بیشتر» فهرست هنرجویان و مدرس‌های پنل ادمین
 *
 * این ماژول فقط نوع‌ها و ثابت مشترک را نگه می‌دارد تا هم کوئری سمت سرور و هم
 * جدول کلاینت از یک تعریف استفاده کنند (بدون ایمپورت کد سمت سرور در کلاینت).
 */

/** تعداد رکورد در هر بار بارگذاری — طبق نیاز، ۱۰ مورد */
export const ADMIN_PEOPLE_PAGE_SIZE = 10;

/** سقف شروع صفحه برای جلوگیری از درخواست‌های نامعتبر/بزرگ */
export const ADMIN_PEOPLE_MAX_OFFSET = 100_000;

export interface AdminStudentRow {
  id: number;
  fullName: string;
  username: string;
  isActive: boolean;
  phone: string | null; // فقط در پنل ادمین
  nationalId: string | null; // فقط در پنل ادمین
  parentPhone: string | null; // فقط در پنل ادمین
  avatarKey: string | null;
  // آپدیت ۱۰ — اطلاعیه غیرفعال‌سازی (فقط پنل ادمین)
  deactivationReason: string | null;
  deactivationAmount: number | null;
  deactivationPayUrl: string | null;
  deactivationPayTitle: string | null;
  deactivatedAt: string | null;
  createdAt: string;
  courses: {
    id: number;
    title: string;
    isActive: boolean;
    groupId?: number | null;
    groupCode?: string | null;
  }[];
}

export interface AdminTeacherRow {
  id: number;
  fullName: string;
  username: string;
  isActive: boolean;
  nationalId: string | null; // فقط در پنل ادمین
  avatarKey: string | null;
  createdAt: string;
  // آپدیت ۲۳ — هر تخصیص «دوره + گروه» است
  courses: {
    id: number;
    title: string;
    isActive: boolean;
    groupId?: number | null;
    groupCode?: string | null;
  }[];
}

/** آپدیت ۲۹ — فیلتر سمت سرور فهرست هنرجویان */
export interface AdminStudentFilters {
  q?: string;
  courseId?: number | null;
  groupId?: number | null;
}

/** خروجی یک بار بارگذاری (صفحه بعد) */
export interface AdminPeopleChunk<T> {
  rows: T[];
  total: number;
  /** شروع صفحه بعد؛ `null` یعنی رکورد بیشتری نیست */
  nextOffset: number | null;
  error?: string;
}
