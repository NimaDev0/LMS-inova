/**
 * آپدیت ۱۹ — بارگذاری صفحه‌به‌صفحه هنرجویان و مدرس‌ها در پنل ادمین
 *
 * - بار اول فقط ۱۰ رکورد خوانده می‌شود؛ هر کلیک «بارگذاری بیشتر» دقیقاً ۱۰ رکورد
 *   بعدی را با `skip/take` می‌آورد (بدون دریافت دوباره رکوردهای قبلی).
 * - تعداد کل با یک `count` جدا خوانده می‌شود و در همان تراکنش با کوئری صفحه
 *   اجرا می‌گردد (۲ کوئری، نه N+1).
 * - فقط فیلدهای لازم برای همین جدول `select` شده‌اند (نه `include` کامل مدل).
 *
 * آپدیت ۲۹ — فیلتر سمت سرور دوره/گروه + جست‌وجو برای صفحه هنرجویان:
 * همه شرط‌ها در `where` دیتابیس اعمال می‌شوند؛ هیچ فهرست کاملی به کلاینت
 * فرستاده نمی‌شود و صفحه‌بندی همچنان `take = 10` است.
 */
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import {
  ADMIN_PEOPLE_MAX_OFFSET,
  ADMIN_PEOPLE_PAGE_SIZE,
  type AdminPeopleChunk,
  type AdminStudentFilters,
  type AdminStudentRow,
  type AdminTeacherRow,
} from "@/lib/admin-people-types";

export {
  ADMIN_PEOPLE_MAX_OFFSET,
  ADMIN_PEOPLE_PAGE_SIZE,
} from "@/lib/admin-people-types";
export type {
  AdminPeopleChunk,
  AdminStudentFilters,
  AdminStudentRow,
  AdminTeacherRow,
} from "@/lib/admin-people-types";

/** شروع صفحه معتبر (عدد صحیح نامنفی و محدود) */
export function normalizePeopleOffset(value: number | undefined): number {
  if (!Number.isInteger(value) || (value ?? 0) < 0) return 0;
  return Math.min(value as number, ADMIN_PEOPLE_MAX_OFFSET);
}

const studentSelect = {
  id: true,
  fullName: true,
  username: true,
  isActive: true,
  phone: true,
  nationalId: true,
  parentPhone: true,
  avatarKey: true,
  deactivationReason: true,
  deactivationAmount: true,
  deactivationPayUrl: true,
  deactivationPayTitle: true,
  deactivatedAt: true,
  createdAt: true,
  enrollments: {
    select: {
      groupId: true,
      course: { select: { id: true, title: true, isActive: true } },
      group: { select: { code: true } },
    },
  },
} as const;

const teacherSelect = {
  id: true,
  fullName: true,
  username: true,
  isActive: true,
  nationalId: true,
  avatarKey: true,
  createdAt: true,
  teacherCourses: {
    select: {
      groupId: true,
      course: { select: { id: true, title: true, isActive: true } },
      group: { select: { code: true } },
    },
  },
} as const;

/** فیلترهای معتبر: متن کوتاه‌شده و شناسه‌های مثبت؛ گروه بدون دوره نادیده گرفته می‌شود */
export function normalizeAdminStudentFilters(filters: AdminStudentFilters = {}): {
  q: string;
  courseId: number | null;
  groupId: number | null;
} {
  const q = (filters.q ?? "").trim().slice(0, 100);
  const courseId =
    Number.isInteger(filters.courseId) && Number(filters.courseId) > 0
      ? Number(filters.courseId)
      : null;
  const groupId =
    courseId && Number.isInteger(filters.groupId) && Number(filters.groupId) > 0
      ? Number(filters.groupId)
      : null;
  return { q, courseId, groupId };
}

/**
 * شرط دیتابیس فهرست هنرجویان.
 * جست‌وجو روی نام، نام کاربری، کد ملی و تلفن (فیلدهای مجاز ادمین) است.
 */
export function buildAdminStudentWhere(
  filters: AdminStudentFilters = {}
): Prisma.UserWhereInput {
  const { q, courseId, groupId } = normalizeAdminStudentFilters(filters);
  const where: Prisma.UserWhereInput = { role: "STUDENT" };

  if (q) {
    where.OR = [
      { fullName: { contains: q } },
      { username: { contains: q } },
      { nationalId: { contains: q } },
      { phone: { contains: q } },
    ];
  }

  // عضویت فعال در دوره/گروه انتخاب‌شده — هر هنرجو در هر دوره یک ردیف دارد
  if (courseId || groupId) {
    where.enrollments = {
      some: {
        ...(courseId ? { courseId } : {}),
        ...(groupId ? { groupId } : {}),
      },
    };
  }

  return where;
}

/** تعداد هنرجویان مطابق فیلترها (برای محاسبه تعداد صفحات) */
export async function countAdminStudents(
  filters: AdminStudentFilters = {}
): Promise<number> {
  return db.user.count({ where: buildAdminStudentWhere(filters) });
}

export interface AdminStudentsPageResult extends AdminPeopleChunk<AdminStudentRow> {
  page: number;
  totalPages: number;
}

/**
 * یک صفحه از هنرجویان با فیلترهای سمت سرور.
 * حالت `page` برای صفحه‌بندی لینکی و حالت `offset` برای سازگاری با «بارگذاری بیشتر» است.
 */
export async function loadAdminStudentsPage(
  options: { offset?: number; page?: number; filters?: AdminStudentFilters } = {}
): Promise<AdminStudentsPageResult> {
  const where = buildAdminStudentWhere(options.filters);
  const total = await db.user.count({ where });
  const totalPages = Math.max(1, Math.ceil(total / ADMIN_PEOPLE_PAGE_SIZE));

  const requestedPage =
    Number.isInteger(options.page) && (options.page ?? 0) > 0
      ? Math.min(options.page as number, totalPages)
      : 0;
  const offset =
    requestedPage > 0
      ? (requestedPage - 1) * ADMIN_PEOPLE_PAGE_SIZE
      : normalizePeopleOffset(options.offset);

  const rows = await db.user.findMany({
    where,
    // ترتیب پایدار: معیار دوم `id` است تا صفحه‌بندی skip/take رکورد تکراری/جاافتاده نداشته باشد
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: offset,
    take: ADMIN_PEOPLE_PAGE_SIZE,
    select: studentSelect,
  });

  const items: AdminStudentRow[] = rows.map((s) => ({
    id: s.id,
    fullName: s.fullName,
    username: s.username,
    isActive: s.isActive,
    phone: s.phone,
    nationalId: s.nationalId,
    parentPhone: s.parentPhone,
    avatarKey: s.avatarKey,
    deactivationReason: s.deactivationReason,
    deactivationAmount: s.deactivationAmount,
    deactivationPayUrl: s.deactivationPayUrl,
    deactivationPayTitle: s.deactivationPayTitle,
    deactivatedAt: s.deactivatedAt ? s.deactivatedAt.toISOString() : null,
    createdAt: s.createdAt.toISOString(),
    courses: s.enrollments.map((e) => ({
      id: e.course.id,
      title: e.course.title,
      isActive: e.course.isActive,
      groupId: e.groupId,
      groupCode: e.group?.code ?? null,
    })),
  }));

  const consumed = offset + items.length;
  return {
    rows: items,
    total,
    nextOffset: items.length > 0 && consumed < total ? consumed : null,
    page: requestedPage || Math.min(Math.floor(offset / ADMIN_PEOPLE_PAGE_SIZE) + 1, totalPages),
    totalPages,
  };
}

export async function loadAdminTeachersPage(
  options: { offset?: number } = {}
): Promise<AdminPeopleChunk<AdminTeacherRow>> {
  const offset = normalizePeopleOffset(options.offset);

  const [total, rows] = await Promise.all([
    db.user.count({ where: { role: "TEACHER" } }),
    db.user.findMany({
      where: { role: "TEACHER" },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: offset,
      take: ADMIN_PEOPLE_PAGE_SIZE,
      select: teacherSelect,
    }),
  ]);

  const items: AdminTeacherRow[] = rows.map((t) => ({
    id: t.id,
    fullName: t.fullName,
    username: t.username,
    isActive: t.isActive,
    nationalId: t.nationalId,
    avatarKey: t.avatarKey,
    createdAt: t.createdAt.toISOString(),
    courses: t.teacherCourses.map((tc) => ({
      id: tc.course.id,
      title: tc.course.title,
      isActive: tc.course.isActive,
      groupId: tc.groupId,
      groupCode: tc.group?.code ?? null,
    })),
  }));

  const consumed = offset + items.length;
  return {
    rows: items,
    total,
    nextOffset: items.length > 0 && consumed < total ? consumed : null,
  };
}

/** گزینه‌های تخصیص دوره/گروه (فقط فیلدهای لازم فرم) */
export async function loadCourseOptions() {
  return db.course.findMany({
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: {
      id: true,
      title: true,
      isActive: true,
      groups: {
        orderBy: [{ letter: "asc" }, { term: "asc" }],
        select: { id: true, code: true, isActive: true },
      },
    },
  });
}
