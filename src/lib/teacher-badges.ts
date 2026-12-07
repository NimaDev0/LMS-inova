/**
 * بهینه‌سازی «آخرین نشان‌های کسب‌شده» پنل مدرس — منطق سمت سرور
 *
 * - دامنه دسترسی مدرس با یک شرط رابطه‌ای در خود کوئری اعمال می‌شود؛ بنابراین
 *   نیازی به خواندن فهرست هنرجویان/دوره‌ها و ساختن آرایه شناسه‌ها نیست و
 *   هیچ Query اضافه یا N+1 ایجاد نمی‌شود.
 * - صفحه‌بندی با `skip/take` انجام می‌شود و تعداد کل با یک `count` جدا خوانده
 *   می‌شود؛ هیچ‌گاه همه رکوردها دریافت نمی‌شوند.
 * - حذف فقط روی جدول `StudentBadge` انجام می‌شود؛ هنرجو، امتیازها، تکالیف،
 *   رتبه‌بندی و سایر سوابق آموزشی هیچ وابستگی Cascade به این جدول ندارند و
 *   دست‌نخورده می‌مانند.
 * - محدودیت دسترسی مدرس پیش از حذف دوباره سمت سرور بررسی می‌شود (جلوگیری از IDOR).
 */
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { faNumber } from "@/lib/utils";
import { clampServerPage, serverTotalPages } from "@/lib/pagination";
import {
  TEACHER_BADGE_DELETE_LIMIT,
  TEACHER_BADGE_PAGE_SIZE,
} from "@/lib/teacher-badges-shared";

export { TEACHER_BADGE_DELETE_LIMIT, TEACHER_BADGE_PAGE_SIZE } from "@/lib/teacher-badges-shared";

/**
 * شرط دامنه مدرس: نشان‌های هنرجویانی که در حداقل یکی از دوره‌های
 * تخصیص‌یافته به همین مدرس ثبت‌نام کرده‌اند.
 */
export function teacherBadgeScopeWhere(teacherId: number): Prisma.StudentBadgeWhereInput {
  return {
    student: {
      enrollments: {
        some: { course: { teacherCourses: { some: { teacherId } } } },
      },
    },
  };
}

/** شرط شمارش هنرجویان متمایز دوره‌های مدرس (بدون خواندن فهرست ثبت‌نام‌ها) */
export function teacherStudentScopeWhere(teacherId: number): Prisma.UserWhereInput {
  return {
    role: "STUDENT",
    enrollments: {
      some: { course: { teacherCourses: { some: { teacherId } } } },
    },
  };
}

export interface TeacherBadgeAwardRow {
  id: number;
  studentId: number;
  studentName: string;
  avatarKey: string | null;
  badgeId: number;
  badgeTitle: string;
  badgeKind: string;
  iconName: string | null;
  iconKey: string | null;
  awardedAt: Date;
}

/**
 * خواندن یک صفحه از نشان‌های کسب‌شده هنرجویان مدرس
 *
 * تنها سه کوئری اجرا می‌شود: شمارش کل نشان‌ها، شمارش هنرجویان متمایز و
 * دریافت همان صفحه (۱۰ رکورد) همراه با نام/تصویر هنرجو و مشخصات نشان؛
 * بنابراین هیچ درخواست تکراری یا N+1 رخ نمی‌دهد و کل رکوردها دریافت نمی‌شوند.
 */
export async function loadTeacherBadgeAwards(input: {
  teacherId: number;
  page: number;
}): Promise<{
  total: number;
  studentCount: number;
  page: number;
  totalPages: number;
  rows: TeacherBadgeAwardRow[];
}> {
  const scope = teacherBadgeScopeWhere(input.teacherId);

  const [total, studentCount] = await Promise.all([
    db.studentBadge.count({ where: scope }),
    db.user.count({ where: teacherStudentScopeWhere(input.teacherId) }),
  ]);

  const totalPages = serverTotalPages(total, TEACHER_BADGE_PAGE_SIZE);
  const page = clampServerPage(input.page, totalPages);

  const rows =
    total === 0
      ? []
      : await db.studentBadge.findMany({
          where: scope,
          orderBy: [{ awardedAt: "desc" }, { id: "desc" }],
          skip: (page - 1) * TEACHER_BADGE_PAGE_SIZE,
          take: TEACHER_BADGE_PAGE_SIZE,
          select: {
            id: true,
            studentId: true,
            badgeId: true,
            awardedAt: true,
            student: { select: { fullName: true, avatarKey: true } },
            badge: { select: { title: true, kind: true, iconName: true, iconKey: true } },
          },
        });

  return {
    total,
    studentCount,
    page,
    totalPages,
    rows: rows.map((row) => ({
      id: row.id,
      studentId: row.studentId,
      studentName: row.student.fullName,
      avatarKey: row.student.avatarKey,
      badgeId: row.badgeId,
      badgeTitle: row.badge.title,
      badgeKind: row.badge.kind,
      iconName: row.badge.iconName,
      iconKey: row.badge.iconKey,
      awardedAt: row.awardedAt,
    })),
  };
}

const deleteSchema = z.object({
  ids: z
    .array(
      z
        .number({ invalid_type_error: "شناسه نشان نامعتبر است." })
        .int("شناسه نشان نامعتبر است.")
        .positive("شناسه نشان نامعتبر است.")
    )
    .min(1, "حداقل یک نشان را انتخاب کنید.")
    .max(
      TEACHER_BADGE_DELETE_LIMIT,
      `حداکثر ${faNumber(TEACHER_BADGE_DELETE_LIMIT)} نشان در هر درخواست قابل حذف است.`
    ),
  operation: z.enum(["single", "bulk"]),
});

export interface TeacherBadgeDeleteResult {
  error?: string;
  success?: string;
  /** تعداد نشان‌هایی که واقعاً حذف شدند */
  deleted?: number;
}

/**
 * حذف دائمی نشان‌های انتخاب‌شده توسط مدرس — مستقل از لایه HTTP تا قابل تست باشد.
 *
 * ۱) نقش و فعال‌بودن کاربر دوباره بررسی می‌شود (علاوه بر کنترل اکشن سرور).
 * ۲) شناسه‌ها با Zod اعتبارسنجی می‌شوند و سقف تعداد دارند.
 * ۳) هر شناسه باید در دامنه مجاز همین مدرس باشد؛ در غیر این صورت هیچ ردیفی
 *    حذف نمی‌شود (حذف نیمه‌کاره ممکن نیست).
 * ۴) فقط ردیف‌های `StudentBadge` حذف می‌شوند؛ هیچ رکورد آموزشی دیگری تغییر نمی‌کند.
 */
export async function deleteTeacherBadgeAwards(input: {
  actor: { id: number; fullName: string; role: string; isActive: boolean };
  ids: number[];
  operation: "single" | "bulk";
}): Promise<TeacherBadgeDeleteResult> {
  if (!input.actor || input.actor.role !== "TEACHER" || !input.actor.isActive) {
    return { error: "فقط مدرس مجاز به حذف نشان هنرجویان است." };
  }

  const parsed = deleteSchema.safeParse({
    ids: Array.isArray(input.ids) ? input.ids : [],
    operation: input.operation,
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "درخواست نامعتبر است." };
  }

  const uniqueIds = [...new Set(parsed.data.ids)];
  const scope = teacherBadgeScopeWhere(input.actor.id);

  try {
    const outcome = await db.$transaction(async (tx) => {
      const rows = await tx.studentBadge.findMany({
        where: { id: { in: uniqueIds }, ...scope },
        select: { id: true },
      });

      // اگر حتی یک شناسه بیرون از دامنه مدرس باشد، کل درخواست رد می‌شود
      if (rows.length !== uniqueIds.length) {
        return { forbidden: true as const, deleted: 0 };
      }

      const removed = await tx.studentBadge.deleteMany({
        where: { id: { in: rows.map((row) => row.id) } },
      });

      return { forbidden: false as const, deleted: removed.count };
    });

    if (outcome.forbidden) {
      return {
        error: "برخی نشان‌های انتخاب‌شده در دامنه دسترسی شما نیست؛ هیچ نشانی حذف نشد.",
      };
    }

    if (outcome.deleted === 0) {
      return { error: "نشانی برای حذف پیدا نشد؛ احتمالاً پیش‌تر حذف شده است." };
    }

    return {
      success:
        outcome.deleted === 1
          ? "نشان انتخاب‌شده حذف شد."
          : `${faNumber(outcome.deleted)} نشان انتخاب‌شده حذف شد.`,
      deleted: outcome.deleted,
    };
  } catch (error) {
    console.error("[teacher-badge-delete]", error instanceof Error ? error.message : error);
    return { error: "حذف نشان ناموفق بود. لطفاً دوباره تلاش کنید." };
  }
}
