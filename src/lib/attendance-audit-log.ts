/**
 * آپدیت ۱۷.۱ — Audit Log حضور و غیاب: صفحه‌بندی سمت سرور + حذف دائمی
 *
 * - صفحه‌بندی همیشه سمت سرور و در دیتابیس است: تعداد کل با یک `count` و سپس
 *   فقط ۱۰ رکورد همان صفحه با `skip/take` خوانده می‌شود (بدون دریافت کل جدول).
 * - ترتیب پایدار: جدیدترین‌ها اول و در صورت یکسان بودن `createdAt`، شناسه
 *   بزرگ‌تر اول.
 * - فیلترها همان فیلترهای صفحه ادمین هستند: جست‌وجو (نام هنرجو/کاربر/توضیح)،
 *   دوره و جلسه. فیلتر وضعیت فقط در آدرس حفظ می‌شود، چون Audit Log شامل
 *   رویدادهای مدیریتی (شروع/پایان جلسه) هم هست.
 * - حذف فقط ردیف‌های همین جدول را پاک می‌کند. `AttendanceRecord`،
 *   `AttendanceSession` و وضعیت واقعی هنرجویان هیچ تغییر یا Cascade‌ای نمی‌گیرند.
 * - سابقه حذف در جدول `AppSetting` (مستقل از Audit Log و بدون صفحه حذف) و در
 *   همان تراکنش ثبت می‌شود؛ اگر حذف انجام نشد سابقه‌ای هم ساخته نمی‌شود.
 */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { faNumber } from "@/lib/utils";
import {
  ATTENDANCE_AUDIT_ACTION_LABELS,
  ATTENDANCE_AUDIT_DELETE_LIMIT,
  ATTENDANCE_AUDIT_PAGE_SIZE,
  attendanceAuditTotalPages,
} from "@/lib/attendance-audit-shared";

/** پیشوند کلید سابقه حذف در AppSetting */
export const ATTENDANCE_AUDIT_DELETION_KEY_PREFIX = "attendance.audit.deletion.";

const pageSchema = z.coerce.number().int().min(1).max(1_000_000);

/** شماره صفحه معتبر از پارامتر آدرس — هر ورودی نامعتبر به صفحه ۱ برمی‌گردد */
export function parseAttendanceAuditPage(value: string | string[] | undefined): number {
  const raw = Array.isArray(value) ? value[0] : value;
  const parsed = pageSchema.safeParse(raw);
  return parsed.success ? parsed.data : 1;
}

/** محدودکردن صفحه به بازه معتبر (اگر صفحه جاری خالی/حذف شد) */
export function clampAttendanceAuditPage(page: number, totalPages: number): number {
  if (!Number.isFinite(page) || page < 1) return 1;
  return Math.min(Math.trunc(page), Math.max(1, totalPages));
}

export interface AttendanceAuditItem {
  id: number;
  action: string;
  actionLabel: string;
  actorName: string;
  actorRole: string;
  studentName: string | null;
  previousStatus: string | null;
  newStatus: string | null;
  details: string;
  createdAt: Date;
}

export interface AttendanceAuditQuery {
  q?: string;
  courseId?: number | null;
  sessionId?: number | null;
  page?: number;
}

export interface AttendanceAuditResult {
  items: AttendanceAuditItem[];
  total: number;
  totalPages: number;
  page: number;
}

/** ساخت شرط کوئری Audit Log بر اساس فیلترهای صفحه ادمین */
function buildAttendanceAuditWhere(input: AttendanceAuditQuery): Prisma.AttendanceAuditLogWhereInput {
  const q = input.q?.trim();
  const and: Prisma.AttendanceAuditLogWhereInput[] = [];

  if (input.courseId) and.push({ courseId: input.courseId });
  if (input.sessionId) {
    and.push({ attendanceSession: { sessionId: input.sessionId } });
  }
  if (q) {
    and.push({
      OR: [
        { studentName: { contains: q } },
        { actorName: { contains: q } },
        { details: { contains: q } },
      ],
    });
  }

  return and.length ? { AND: and } : {};
}

/** خواندن یک صفحه Audit Log — فقط ستون‌های لازم برای نمایش */
export async function listAttendanceAuditLog(
  input: AttendanceAuditQuery
): Promise<AttendanceAuditResult> {
  const where = buildAttendanceAuditWhere(input);

  const total = await db.attendanceAuditLog.count({ where });
  const totalPages = attendanceAuditTotalPages(total);
  const page = clampAttendanceAuditPage(input.page ?? 1, totalPages);

  const rows = await db.attendanceAuditLog.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * ATTENDANCE_AUDIT_PAGE_SIZE,
    take: ATTENDANCE_AUDIT_PAGE_SIZE,
    select: {
      id: true,
      action: true,
      actorName: true,
      actorRole: true,
      studentName: true,
      previousStatus: true,
      newStatus: true,
      details: true,
      createdAt: true,
    },
  });

  return {
    total,
    totalPages,
    page,
    items: rows.map((row) => ({
      ...row,
      actionLabel: ATTENDANCE_AUDIT_ACTION_LABELS[row.action] ?? row.action,
    })),
  };
}

const deleteSchema = z.object({
  ids: z
    .array(
      z
        .number({ invalid_type_error: "شناسه سابقه نامعتبر است." })
        .int("شناسه سابقه نامعتبر است.")
        .positive("شناسه سابقه نامعتبر است.")
    )
    .min(1, "حداقل یک سابقه را انتخاب کنید.")
    .max(
      ATTENDANCE_AUDIT_DELETE_LIMIT,
      `حداکثر ${faNumber(ATTENDANCE_AUDIT_DELETE_LIMIT)} سابقه در هر درخواست قابل حذف است.`
    ),
  operation: z.enum(["single", "bulk"]),
});

export interface AttendanceAuditDeleteResult {
  error?: string;
  success?: string;
  /** تعداد رکوردهایی که واقعاً حذف شدند */
  deleted?: number;
}

/**
 * حذف دائمی رکوردهای Audit Log حضور و غیاب (تکی و گروهی).
 *
 * ۱) مجوز نقش دوباره بررسی می‌شود (علاوه بر کنترل اکشن سرور).
 * ۲) شناسه‌ها با Zod اعتبارسنجی می‌شوند و سقف تعداد دارند.
 * ۳) فقط ردیف‌های `AttendanceAuditLog` حذف می‌شوند؛ هیچ Cascade یا حذف
 *    `AttendanceRecord`/`AttendanceSession` انجام نمی‌شود.
 * ۴) سابقه حذف فقط هنگام حذف واقعی و در همان تراکنش در AppSetting ثبت می‌شود.
 */
export async function deleteAttendanceAuditLogRows(input: {
  actor: { id: number; fullName: string; role: string; isActive: boolean };
  ids: number[];
  operation: "single" | "bulk";
}): Promise<AttendanceAuditDeleteResult> {
  if (!input.actor || input.actor.role !== "ADMIN" || !input.actor.isActive) {
    return { error: "فقط مدیر سامانه مجاز به حذف سابقه تغییرات حضور و غیاب است." };
  }

  const parsed = deleteSchema.safeParse({
    ids: Array.isArray(input.ids) ? input.ids : [],
    operation: input.operation,
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "درخواست نامعتبر است." };
  }

  const uniqueIds = [...new Set(parsed.data.ids)];

  try {
    const outcome = await db.$transaction(async (tx) => {
      const rows = await tx.attendanceAuditLog.findMany({
        where: { id: { in: uniqueIds } },
        select: { id: true, action: true, createdAt: true },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      });

      if (rows.length === 0) return { deleted: 0 };

      const removed = await tx.attendanceAuditLog.deleteMany({
        where: { id: { in: rows.map((row) => row.id) } },
      });

      if (removed.count > 0) {
        const at = new Date();
        const key = `${ATTENDANCE_AUDIT_DELETION_KEY_PREFIX}${at.toISOString()}-${randomUUID().slice(0, 8)}`;
        await tx.appSetting.create({
          data: {
            key,
            value: JSON.stringify({
              kind: "ATTENDANCE_AUDIT_DELETE",
              scope: "ATTENDANCE",
              operation: parsed.data.operation,
              actorId: input.actor.id,
              actorName: input.actor.fullName,
              at: at.toISOString(),
              count: rows.length,
              records: rows.map((row) => ({
                id: row.id,
                action: row.action,
                createdAt: row.createdAt.toISOString(),
              })),
              note: "فقط سابقه حذف شد؛ وضعیت حضور هنرجویان و جلسات دست‌نخورده‌اند",
            }),
          },
        });
      }

      return { deleted: removed.count };
    });

    if (outcome.deleted === 0) {
      return { error: "سابقه‌ای برای حذف پیدا نشد؛ احتمالاً پیش‌تر حذف شده است." };
    }

    return {
      success: `${faNumber(outcome.deleted)} سابقه تغییر حذف شد؛ وضعیت حضور و غیاب هنرجویان و جلسات تغییری نکرد.`,
      deleted: outcome.deleted,
    };
  } catch (error) {
    console.error(
      "[attendance-audit-delete]",
      error instanceof Error ? error.message : error
    );
    return { error: "حذف سابقه ناموفق بود؛ هیچ تغییری ثبت نشد." };
  }
}
