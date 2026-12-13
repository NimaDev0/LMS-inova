/**
 * آپدیت ۱۹ — بارگذاری صفحه‌به‌صفحه هنرجویان و مدرس‌ها در پنل ادمین
 *
 * - بار اول فقط ۱۰ رکورد خوانده می‌شود؛ هر کلیک «بارگذاری بیشتر» دقیقاً ۱۰ رکورد
 *   بعدی را با `skip/take` می‌آورد (بدون دریافت دوباره رکوردهای قبلی).
 * - تعداد کل با یک `count` جدا خوانده می‌شود و در همان تراکنش با کوئری صفحه
 *   اجرا می‌گردد (۲ کوئری، نه N+1).
 * - فقط فیلدهای لازم برای همین جدول `select` شده‌اند (نه `include` کامل مدل).
 */
import { db } from "@/lib/db";
import {
  ADMIN_PEOPLE_MAX_OFFSET,
  ADMIN_PEOPLE_PAGE_SIZE,
  type AdminPeopleChunk,
  type AdminStudentRow,
  type AdminTeacherRow,
} from "@/lib/admin-people-types";

export {
  ADMIN_PEOPLE_MAX_OFFSET,
  ADMIN_PEOPLE_PAGE_SIZE,
} from "@/lib/admin-people-types";
export type {
  AdminPeopleChunk,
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

export async function loadAdminStudentsPage(
  options: { offset?: number } = {}
): Promise<AdminPeopleChunk<AdminStudentRow>> {
  const offset = normalizePeopleOffset(options.offset);

  // شمارش و صفحه در یک رفت‌وبرگشت موازی (بدون تراکنش نوشتنی؛ فقط خواندن)
  const [total, rows] = await Promise.all([
    db.user.count({ where: { role: "STUDENT" } }),
    db.user.findMany({
      where: { role: "STUDENT" },
      // ترتیب پایدار: معیار دوم `id` است تا صفحه‌بندی skip/take رکورد تکراری/جاافتاده نداشته باشد
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: offset,
      take: ADMIN_PEOPLE_PAGE_SIZE,
      select: studentSelect,
    }),
  ]);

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
