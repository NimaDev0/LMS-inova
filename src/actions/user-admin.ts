"use server";

/**
 * آپدیت ۰۵ — مدیریت کاربران (هنرجو/مدرس)
 *
 * قاعده‌های امنیتی:
 *  - همه اکشن‌ها فقط برای ADMIN و با اعتبارسنجی دوباره سمت سرور
 *  - شناسه‌ها با Zod اعتبارسنجی و نقش کاربران دوباره از دیتابیس بررسی می‌شود (ضد IDOR)
 *  - عملیات گروهی در Transaction انجام می‌شود (بدون وضعیت نیمه‌کاره)
 *  - حساب ادمین اصلی هرگز هدف عملیات نیست
 *  - همه عملیات در Audit Log ثبت می‌شود و Audit Log با حذف حساب پاک نمی‌شود
 *  - حذف کامل بدون بررسی وابستگی و عبارت تأیید اجرا نمی‌شود
 */
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAdminApi } from "@/lib/guards";
import { getStorage } from "@/lib/storage";
import { avatarSrc } from "@/lib/avatar";
import { ROLE_LABELS } from "@/lib/validation";

const BULK_ROLES = ["STUDENT", "TEACHER"] as const;
type BulkRole = (typeof BULK_ROLES)[number];

const idsSchema = z
  .array(z.number({ invalid_type_error: "شناسه کاربر نامعتبر است" }).int().positive())
  .min(1, "حداقل یک کاربر را انتخاب کنید")
  .max(200, "حداکثر ۲۰۰ کاربر در هر عملیات قابل انتخاب است");

function normalizeIds(input: unknown): number[] | null {
  const parsed = idsSchema.safeParse(input);
  if (!parsed.success) return null;
  return Array.from(new Set(parsed.data));
}

function refreshUserViews() {
  revalidatePath("/admin/students");
  revalidatePath("/admin/teachers");
  revalidatePath("/admin");
  revalidatePath("/admin/courses");
  revalidatePath("/teacher");
  revalidatePath("/dashboard");
}

/** شناسه ادمین اصلی (قدیمی‌ترین حساب مدیر) — هرگز هدف عملیات گروهی نیست */
async function getPrimaryAdminId(): Promise<number | null> {
  const admin = await db.user.findFirst({
    where: { role: "ADMIN" },
    orderBy: { id: "asc" },
    select: { id: true },
  });
  return admin?.id ?? null;
}

/**
 * خواندن امن اهداف عملیات: هر شناسه باید واقعاً یک هنرجو یا مدرس باشد.
 * اگر حتی یک شناسه نامعتبر باشد کل عملیات رد می‌شود (بدون اعمال ناقص).
 */
async function loadTargets(ids: number[]) {
  const users = await db.user.findMany({
    where: { id: { in: ids }, role: { in: [...BULK_ROLES] } },
    select: {
      id: true,
      fullName: true,
      username: true,
      role: true,
      isActive: true,
      avatarKey: true,
    },
  });
  if (users.length !== ids.length) return null;
  return users;
}

// ===============================================================
// قابلیت ۲ — دوره‌های تخصیص‌یافته (مشاهده با آیکون چشم)
// ===============================================================

export interface AssignedCourseItem {
  id: number;
  title: string;
  isActive: boolean;
  sessionsCount: number;
  studentsCount: number;
  teacherNames: string;
  groupCodes: string[];
}

export interface AssignedCoursesResult {
  error?: string;
  user?: {
    id: number;
    fullName: string;
    role: string;
    roleLabel: string;
    isActive: boolean;
    createdAt: string;
    avatarUrl: string | null;
  };
  courses?: AssignedCourseItem[];
}

export async function loadUserCoursesAction(userIdInput: unknown): Promise<AssignedCoursesResult> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };

  const parsedId = z.number().int().positive().safeParse(userIdInput);
  if (!parsedId.success) return { error: "شناسه کاربر نامعتبر است." };

  const userId = parsedId.data;
  // نقش در همان کوئری اعتبارسنجی می‌شود؛ امکان خواندن دوره‌های کاربران دیگر یا ادمین وجود ندارد
  const user = await db.user.findFirst({
    where: { id: userId, role: { in: [...BULK_ROLES] } },
    select: {
      id: true,
      fullName: true,
      role: true,
      isActive: true,
      createdAt: true,
      avatarKey: true,
      enrollments: {
        orderBy: { createdAt: "asc" },
        select: {
          groupId: true,
          group: { select: { code: true } },
          course: {
            select: {
              id: true,
              title: true,
              isActive: true,
              _count: { select: { sessions: true, enrollments: true } },
              teacherCourses: { select: { teacher: { select: { id: true, fullName: true } } } },
            },
          },
        },
      },
      teacherCourses: {
        orderBy: { createdAt: "asc" },
        select: {
          groupId: true,
          group: { select: { code: true } },
          course: {
            select: {
              id: true,
              title: true,
              isActive: true,
              _count: { select: { sessions: true, enrollments: true } },
              teacherCourses: { select: { teacher: { select: { id: true, fullName: true } }, group: { select: { code: true } } } },
            },
          },
        },
      },
    },
  });

  if (!user) return { error: "کاربر موردنظر پیدا نشد." };

  // هر دوره فقط یک‌بار نمایش داده شود؛ برای مدرس، گروه‌های متعدد همان دوره جمع می‌شوند
  type CourseAgg = {
    id: number;
    title: string;
    isActive: boolean;
    sessionsCount: number;
    studentsCount: number;
    teacherIds: Set<number>;
    teacherNames: string[];
    groupCodes: Set<string>;
  };
  const byCourse = new Map<number, CourseAgg>();

  if (user.role === "TEACHER") {
    for (const row of user.teacherCourses) {
      const course = row.course;
      const agg = byCourse.get(course.id) ?? {
        id: course.id,
        title: course.title,
        isActive: course.isActive,
        sessionsCount: course._count.sessions,
        studentsCount: course._count.enrollments,
        teacherIds: new Set<number>(),
        teacherNames: [],
        groupCodes: new Set<string>(),
      };
      if (row.group?.code) agg.groupCodes.add(row.group.code);
      for (const tc of course.teacherCourses) {
        if (tc.teacher?.id && !agg.teacherIds.has(tc.teacher.id)) {
          agg.teacherIds.add(tc.teacher.id);
          if (tc.teacher.fullName) agg.teacherNames.push(tc.teacher.fullName);
        }
        if (tc.group?.code) agg.groupCodes.add(tc.group.code);
      }
      byCourse.set(course.id, agg);
    }
  } else {
    for (const row of user.enrollments) {
      const course = row.course;
      const agg = byCourse.get(course.id) ?? {
        id: course.id,
        title: course.title,
        isActive: course.isActive,
        sessionsCount: course._count.sessions,
        studentsCount: course._count.enrollments,
        teacherIds: new Set<number>(),
        teacherNames: [],
        groupCodes: new Set<string>(),
      };
      if (row.group?.code) agg.groupCodes.add(row.group.code);
      for (const tc of course.teacherCourses) {
        if (tc.teacher?.id && !agg.teacherIds.has(tc.teacher.id)) {
          agg.teacherIds.add(tc.teacher.id);
          if (tc.teacher.fullName) agg.teacherNames.push(tc.teacher.fullName);
        }
      }
      byCourse.set(course.id, agg);
    }
  }

  const courses: AssignedCourseItem[] = [...byCourse.values()].map((agg) => ({
    id: agg.id,
    title: agg.title,
    isActive: agg.isActive,
    sessionsCount: agg.sessionsCount,
    studentsCount: agg.studentsCount,
    teacherNames: agg.teacherNames.join("، "),
    groupCodes: [...agg.groupCodes],
  }));

  return {
    user: {
      id: user.id,
      fullName: user.fullName,
      role: user.role,
      roleLabel: ROLE_LABELS[user.role] ?? user.role,
      isActive: user.isActive,
      createdAt: user.createdAt.toISOString(),
      avatarUrl: avatarSrc(user.id, user.avatarKey),
    },
    courses,
  };
}

// ===============================================================
// قابلیت ۴ — عملیات گروهی
// ===============================================================

export interface BulkResult {
  error?: string;
  success?: string;
  updated?: number;
}

/** عملیات A — فعال/غیرفعال‌سازی حساب (تمام اطلاعات و روابط حفظ می‌شود) */
export async function bulkSetActiveAction(input: {
  ids: unknown;
  isActive: boolean;
}): Promise<BulkResult> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };

  const ids = normalizeIds(input.ids);
  if (!ids) return { error: "فهرست کاربران نامعتبر است." };
  if (typeof input.isActive !== "boolean") return { error: "وضعیت درخواستی نامعتبر است." };

  const targets = await loadTargets(ids);
  if (!targets) return { error: "برخی کاربران یافت نشدند یا نقش آن‌ها مجاز نیست. صفحه را بازخوانی کنید." };

  const primaryAdminId = await getPrimaryAdminId();
  const isActive = input.isActive;
  const allowed = targets.filter(
    (user) => user.id !== primaryAdminId && user.isActive !== isActive
  );
  if (allowed.length === 0) {
    return {
      error: isActive
        ? "همه کاربران انتخاب‌شده از قبل فعال هستند."
        : "همه کاربران انتخاب‌شده از قبل غیرفعال هستند.",
      updated: 0,
    };
  }

  const targetIds = allowed.map((user) => user.id);

  try {
    await db.$transaction(async (tx) => {
      await tx.user.updateMany({
        where: { id: { in: targetIds }, role: { in: [...BULK_ROLES] } },
        data: { isActive },
      });
      // با غیرفعال‌سازی، نشست‌های فعال کاربر بی‌درنگ باطل می‌شود
      if (!isActive) {
        await tx.authSession.deleteMany({ where: { userId: { in: targetIds } } });
      }
      await tx.auditLog.createMany({
        data: allowed.map((user) => ({
          actorId: admin.id,
          actorName: admin.fullName,
          action: isActive ? "USER_ACTIVATED" : "USER_DEACTIVATED",
          entityType: "User",
          entityId: user.id,
          details: JSON.stringify({ role: user.role, bulk: true }),
        })),
      });
    });
  } catch (error) {
    console.error("[users:bulk-active]", error instanceof Error ? error.message : error);
    return { error: "اجرای عملیات ناموفق بود؛ هیچ تغییری ثبت نشد." };
  }

  refreshUserViews();
  return {
    success: isActive
      ? `${allowed.length} حساب فعال شد.`
      : `${allowed.length} حساب غیرفعال شد و نشست‌های فعال آن‌ها باطل گردید.`,
    updated: allowed.length,
  };
}

/**
 * عملیات B — حذف حساب با حفظ سوابق آموزشی
 * اطلاعات هویتی غیرضروری حذف/ناشناس می‌شود؛ تکالیف، ارزیابی‌ها، حضور و غیاب،
 * امتیازها، نشان‌ها و تیکت‌ها دست‌نخورده می‌مانند.
 */
export async function bulkAnonymizeAction(input: { ids: unknown }): Promise<BulkResult> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };

  const ids = normalizeIds(input.ids);
  if (!ids) return { error: "فهرست کاربران نامعتبر است." };

  const targets = await loadTargets(ids);
  if (!targets) return { error: "برخی کاربران یافت نشدند یا نقش آن‌ها مجاز نیست. صفحه را بازخوانی کنید." };

  const primaryAdminId = await getPrimaryAdminId();
  // کاربرانی که قبلاً با همین روش ناشناس شده‌اند دوباره پردازش نمی‌شوند
  const allowed = targets.filter(
    (user) =>
      user.id !== primaryAdminId &&
      !(user.username.startsWith("deleted-") && !user.isActive)
  );
  if (allowed.length === 0) return { error: "حساب ادمین اصلی قابل حذف نیست یا این حساب‌ها قبلاً حذف شده‌اند." };

  const targetIds = allowed.map((user) => user.id);
  const avatarKeys = allowed.map((user) => user.avatarKey).filter((key): key is string => Boolean(key));

  try {
    await db.$transaction(async (tx) => {
      for (const user of allowed) {
        const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
        await tx.user.update({
          where: { id: user.id },
          data: {
            fullName: "کاربر حذف‌شده",
            username: `deleted-${user.id}-${suffix}`,
            // هش غیرقابل استفاده: ورود با هیچ رمزی ممکن نیست
            passwordHash: `disabled:${suffix}`,
            phone: null,
            nationalId: null,
            parentPhone: null,
            avatarKey: null,
            isActive: false,
          },
        });
      }

      // نشست‌ها و اعلان‌های شخصی حذف می‌شوند (اطلاعات شخصی غیرضروری)
      await tx.authSession.deleteMany({ where: { userId: { in: targetIds } } });
      await tx.notification.deleteMany({ where: { userId: { in: targetIds } } });

      // نام نمایشی در پیام‌های تیکت ناشناس می‌شود؛ متن پیام و سابقه حفظ می‌گردد
      await tx.ticketMessage.updateMany({
        where: { senderId: { in: targetIds } },
        data: { senderName: "کاربر حذف‌شده" },
      });

      await tx.auditLog.createMany({
        data: allowed.map((user) => ({
          actorId: admin.id,
          actorName: admin.fullName,
          action: "USER_DELETED_KEEP_RECORDS",
          entityType: "User",
          entityId: user.id,
          // هیچ داده هویتی در لاگ ذخیره نمی‌شود
          details: JSON.stringify({ role: user.role, mode: "anonymize", bulk: true }),
        })),
      });
    });
  } catch (error) {
    console.error("[users:bulk-anonymize]", error instanceof Error ? error.message : error);
    return { error: "حذف حساب ناموفق بود؛ هیچ تغییری ثبت نشد." };
  }

  // حذف فایل تصویر پروفایل فقط پس از موفقیت تراکنش
  const storage = getStorage();
  await Promise.allSettled(avatarKeys.map((key) => storage.delete(key)));

  refreshUserViews();
  return {
    success: `${allowed.length} حساب حذف شد؛ سوابق آموزشی، تکالیف، نمرات، حضور و غیاب و مکاتبات حفظ شدند.`,
    updated: allowed.length,
  };
}

// ---------- عملیات C: پیش‌نمایش حذف کامل ----------

export interface DependencyRow {
  label: string;
  count: number;
  /** true یعنی حذف کاربر این داده را از بین می‌برد */
  blocking: boolean;
}

export interface DeletePreviewUser {
  id: number;
  fullName: string;
  role: string;
  canDelete: boolean;
  dependencies: DependencyRow[];
}

export interface DeletePreviewResult {
  error?: string;
  users?: DeletePreviewUser[];
}

/** بررسی وابستگی‌های واقعی دیتابیس پیش از هر حذف کامل */
async function buildDeletePreview(ids: number[]): Promise<DeletePreviewUser[]> {
  const users = await db.user.findMany({
    where: { id: { in: ids }, role: { in: [...BULK_ROLES] } },
    select: {
      id: true,
      fullName: true,
      role: true,
      _count: {
        select: {
          submissions: true,
          studentScores: true,
          scoreHistories: true,
          badges: true,
          attendanceRecords: true,
          tickets: true,
          messages: true,
          assignmentRecipients: true,
          ticketMessages: true,
          evaluations: true,
          notifications: true,
          authSessions: true,
          enrollments: true,
          teacherCourses: true,
          createdSessions: true,
          createdMaterials: true,
          createdAssignments: true,
          archivedAssignments: true,
          uploadedAssignmentFiles: true,
          attendanceStarted: true,
          attendanceEnded: true,
          attendanceQrTokens: true,
          auditLogs: true,
        },
      },
    },
  });

  return users.map((user) => {
    const counts = user._count;
    const dependencies: DependencyRow[] = [
      { label: "پاسخ تکالیف و نسخه‌های ارسالی", count: counts.submissions, blocking: true },
      { label: "امتیازهای ثبت‌شده", count: counts.studentScores, blocking: true },
      { label: "تاریخچه تغییر امتیاز", count: counts.scoreHistories, blocking: true },
      { label: "نشان‌های کسب‌شده", count: counts.badges, blocking: true },
      { label: "سوابق حضور و غیاب", count: counts.attendanceRecords, blocking: true },
      { label: "پیام‌های پشتیبانی (به‌عنوان هنرجو)", count: counts.tickets, blocking: true },
      { label: "پیام‌های سیستم قدیم", count: counts.messages, blocking: true },
      { label: "مخاطبان اختصاصی تکلیف", count: counts.assignmentRecipients, blocking: true },
      { label: "پیام‌های ارسالی در مکاتبات", count: counts.ticketMessages, blocking: false },
      { label: "ارزیابی‌های ثبت‌شده (به‌عنوان مدرس)", count: counts.evaluations, blocking: false },
      { label: "جلسات/جزوه‌ها/تکالیف ایجادشده", count: counts.createdSessions + counts.createdMaterials + counts.createdAssignments, blocking: false },
      { label: "سوابق شروع/پایان حضور", count: counts.attendanceStarted + counts.attendanceEnded + counts.attendanceQrTokens, blocking: false },
      { label: "Audit Log (حفظ می‌شود)", count: counts.auditLogs, blocking: false },
      { label: "اعلان‌های شخصی (حذف می‌شود)", count: counts.notifications, blocking: false },
      { label: "تخصیص دوره‌ها (حذف می‌شود)", count: counts.enrollments + counts.teacherCourses, blocking: false },
    ].filter((row) => row.count > 0);

    return {
      id: user.id,
      fullName: user.fullName,
      role: user.role,
      canDelete: !dependencies.some((row) => row.blocking),
      dependencies,
    };
  });
}

export async function bulkDeletePreviewAction(input: { ids: unknown }): Promise<DeletePreviewResult> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };

  const ids = normalizeIds(input.ids);
  if (!ids) return { error: "فهرست کاربران نامعتبر است." };

  const primaryAdminId = await getPrimaryAdminId();
  const safeIds = ids.filter((id) => id !== primaryAdminId);

  const users = await buildDeletePreview(safeIds);
  if (users.length === 0) return { error: "کاربر معتبری برای حذف پیدا نشد." };

  return { users };
}

const FULL_DELETE_PHRASE = "حذف کامل";

/**
 * عملیات C — حذف کامل حساب و اطلاعات وابسته
 * فقط زمانی اجرا می‌شود که هیچ سابقه ضروری به کاربر وابسته نباشد.
 */
export async function bulkFullDeleteAction(input: {
  ids: unknown;
  confirmPhrase: unknown;
}): Promise<BulkResult> {
  const admin = await requireAdminApi();
  if (!admin) return { error: "دسترسی غیرمجاز است." };

  const ids = normalizeIds(input.ids);
  if (!ids) return { error: "فهرست کاربران نامعتبر است." };

  if (typeof input.confirmPhrase !== "string" || input.confirmPhrase.trim() !== FULL_DELETE_PHRASE) {
    return { error: `برای تأیید حذف کامل، عبارت «${FULL_DELETE_PHRASE}» را دقیقاً وارد کنید.` };
  }

  const primaryAdminId = await getPrimaryAdminId();
  const safeIds = ids.filter((id) => id !== primaryAdminId);
  if (safeIds.length === 0) return { error: "حساب ادمین اصلی قابل حذف نیست." };

  const targets = await loadTargets(safeIds);
  if (!targets) return { error: "برخی کاربران یافت نشدند یا نقش آن‌ها مجاز نیست." };

  // بررسی دوباره وابستگی‌ها درست پیش از اجرا (نه فقط در پیش‌نمایش)
  const preview = await buildDeletePreview(safeIds);
  const blocked = preview.filter((user) => !user.canDelete);
  if (blocked.length > 0) {
    const names = blocked.map((user) => user.fullName).join("، ");
    return {
      error: `حذف کامل برای «${names}» امکان‌پذیر نیست؛ سوابق آموزشی وابسته وجود دارد. از «حذف حساب با حفظ سوابق» یا «غیرفعال‌سازی» استفاده کنید.`,
    };
  }

  // بکاپ قابل بازیابی از تمام داده‌های تحت تأثیر، پیش از حذف
  const snapshot = {
    createdAt: new Date().toISOString(),
    actor: { id: admin.id, fullName: admin.fullName },
    reason: "full-account-delete",
    users: await db.user.findMany({
      where: { id: { in: safeIds } },
      include: {
        enrollments: true,
        teacherCourses: true,
        notifications: true,
        authSessions: true,
        badges: true,
      },
    }),
  };
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backupKey = `backups/deletions/full-delete-${stamp}-${safeIds.join("-")}.json`;

  try {
    await getStorage().put(backupKey, Buffer.from(JSON.stringify(snapshot, null, 2), "utf8"));
  } catch (error) {
    console.error("[users:full-delete:backup]", error instanceof Error ? error.message : error);
    return { error: "تهیه نسخه پشتیبان پیش از حذف ناموفق بود؛ عملیات متوقف شد." };
  }

  const avatarKeys = targets.map((user) => user.avatarKey).filter((key): key is string => Boolean(key));

  try {
    await db.$transaction(async (tx) => {
      await tx.notification.deleteMany({ where: { userId: { in: safeIds } } });
      await tx.authSession.deleteMany({ where: { userId: { in: safeIds } } });
      await tx.assignmentRecipient.deleteMany({ where: { studentId: { in: safeIds } } });
      await tx.courseEnrollment.deleteMany({ where: { studentId: { in: safeIds } } });
      await tx.teacherCourse.deleteMany({ where: { teacherId: { in: safeIds } } });
      await tx.user.deleteMany({ where: { id: { in: safeIds }, role: { in: [...BULK_ROLES] } } });
      await tx.auditLog.createMany({
        data: targets.map((user) => ({
          actorId: admin.id,
          actorName: admin.fullName,
          action: "USER_FULL_DELETE",
          entityType: "User",
          entityId: user.id,
          details: JSON.stringify({ role: user.role, mode: "full", backupKey }),
        })),
      });
    });
  } catch (error) {
    console.error("[users:full-delete]", error instanceof Error ? error.message : error);
    return { error: "حذف کامل ناموفق بود؛ هیچ تغییری ثبت نشد." };
  }

  const storage = getStorage();
  await Promise.allSettled(avatarKeys.map((key) => storage.delete(key)));

  refreshUserViews();
  return {
    success: `حذف کامل ${targets.length} حساب انجام شد. نسخه پشتیبان: ${backupKey}`,
    updated: targets.length,
  };
}

export type { BulkRole };
