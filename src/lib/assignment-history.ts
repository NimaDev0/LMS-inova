/**
 * آپدیت ۱۷ — «تاریخچه تکالیف» (سمت سرور)
 *
 * مفهوم رکورد: یک ردیف `AuditLog` با `entityType = "Assignment"` که تغییرات
 * مدیریتی تکلیف را ثبت می‌کند. این رکورد هیچ رابطه Prisma با Assignment /
 * Submission / Score / Attachment ندارد؛ بنابراین حذف آن:
 *   - تکلیف اصلی، پاسخ هنرجو، ارزیابی، نمره و فایل‌های پیوست را حذف نمی‌کند
 *   - هیچ Cascade Delete راه نمی‌اندازد
 *
 * امنیت:
 *   - ادمین: همه رکوردهای تاریخچه تکلیف
 *   - مدرس: فقط رکوردهای تکالیف دوره‌های تخصیص‌یافته به خودش
 *   - حذف با Zod اعتبارسنجی می‌شود، محدوده دسترسی دوباره سمت سرور بررسی
 *     می‌گردد (ضد IDOR) و حذف گروهی داخل یک تراکنش انجام می‌شود.
 */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { faNumber } from "@/lib/utils";
import {
  ASSIGNMENT_HISTORY_ACTIONS,
  ASSIGNMENT_HISTORY_DELETE_LIMIT,
  ASSIGNMENT_HISTORY_PAGE_SIZE,
  assignmentHistoryTotalPages,
} from "@/lib/assignment-history-shared";

export const ASSIGNMENT_HISTORY_DELETION_KEY_PREFIX = "assignment.history.deletion.";

const pageSchema = z.coerce.number().int().min(1).max(1_000_000);

/** شماره صفحه معتبر از پارامتر آدرس — ورودی نامعتبر به صفحه ۱ برمی‌گردد */
export function parseAssignmentHistoryPage(value: string | string[] | undefined): number {
  const raw = Array.isArray(value) ? value[0] : value;
  const parsed = pageSchema.safeParse(raw);
  return parsed.success ? parsed.data : 1;
}

/** محدودکردن صفحه به بازه معتبر (اگر صفحه جاری خالی/حذف شد) */
export function clampAssignmentHistoryPage(page: number, totalPages: number): number {
  if (!Number.isFinite(page) || page < 1) return 1;
  return Math.min(Math.trunc(page), Math.max(1, totalPages));
}

/** عملیات مجاز تاریخچه تکلیف — هم برای فیلتر و هم برای حذف */
const ACTION_KEYS = new Set(Object.keys(ASSIGNMENT_HISTORY_ACTIONS));

export function parseAssignmentHistoryAction(
  value: string | string[] | undefined
): string | null {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw && ACTION_KEYS.has(raw) ? raw : null;
}

export interface AssignmentHistoryItem {
  id: number;
  action: string;
  actionLabel: string;
  actorName: string;
  details: string;
  assignmentId: number | null;
  createdAt: Date;
}

export interface AssignmentHistoryQuery {
  role: "ADMIN" | "TEACHER";
  actorId: number;
  q?: string;
  action?: string | null;
  courseId?: number | null;
  page?: number;
}

export interface AssignmentHistoryResult {
  items: AssignmentHistoryItem[];
  total: number;
  totalPages: number;
  page: number;
}

/**
 * شناسه تکالیف در محدوده دسترسی کاربر.
 * `null` یعنی بدون محدودیت (ادمین بدون فیلتر دوره).
 */
async function scopedAssignmentIds(input: {
  role: "ADMIN" | "TEACHER";
  actorId: number;
  courseId?: number | null;
}): Promise<number[] | null> {
  const courseFilter = input.courseId ?? null;

  if (input.role === "ADMIN" && !courseFilter) return null;

  if (input.role === "ADMIN") {
    const rows = await db.assignment.findMany({
      where: { courseId: courseFilter as number },
      select: { id: true },
    });
    return rows.map((row) => row.id);
  }

  // مدرس: فقط دوره‌های تخصیص‌یافته؛ در صورت انتخاب دوره، همان دوره
  const rows = await db.assignment.findMany({
    where: {
      ...(courseFilter ? { courseId: courseFilter } : {}),
      course: { teacherCourses: { some: { teacherId: input.actorId } } },
    },
    select: { id: true },
  });
  return rows.map((row) => row.id);
}

function buildWhere(
  input: AssignmentHistoryQuery,
  ids: number[] | null
): Prisma.AuditLogWhereInput {
  const q = input.q?.trim();
  return {
    entityType: "Assignment",
    ...(input.action ? { action: input.action } : {}),
    ...(ids ? { entityId: { in: ids } } : {}),
    ...(q
      ? {
          OR: [{ actorName: { contains: q } }, { details: { contains: q } }],
        }
      : {}),
  };
}

/** خواندن یک صفحه تاریخچه — فقط ستون‌های لازم و فقط ۱۰ رکورد */
export async function listAssignmentHistory(
  input: AssignmentHistoryQuery
): Promise<AssignmentHistoryResult> {
  const ids = await scopedAssignmentIds(input);
  const where = buildWhere(input, ids);

  const total = await db.auditLog.count({ where });
  const totalPages = assignmentHistoryTotalPages(total);
  const page = clampAssignmentHistoryPage(input.page ?? 1, totalPages);

  const rows = await db.auditLog.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * ASSIGNMENT_HISTORY_PAGE_SIZE,
    take: ASSIGNMENT_HISTORY_PAGE_SIZE,
    select: {
      id: true,
      action: true,
      actorName: true,
      details: true,
      entityId: true,
      createdAt: true,
    },
  });

  return {
    total,
    totalPages,
    page,
    items: rows.map((row) => ({
      id: row.id,
      action: row.action,
      actionLabel: ASSIGNMENT_HISTORY_ACTIONS[row.action] ?? row.action,
      actorName: row.actorName,
      details: row.details,
      assignmentId: row.entityId,
      createdAt: row.createdAt,
    })),
  };
}

const deleteSchema = z.object({
  ids: z
    .array(
      z
        .number({ invalid_type_error: "شناسه رکورد نامعتبر است." })
        .int("شناسه رکورد نامعتبر است.")
        .positive("شناسه رکورد نامعتبر است.")
    )
    .min(1, "حداقل یک رکورد را انتخاب کنید.")
    .max(
      ASSIGNMENT_HISTORY_DELETE_LIMIT,
      `حداکثر ${faNumber(ASSIGNMENT_HISTORY_DELETE_LIMIT)} رکورد در هر درخواست قابل حذف است.`
    ),
  operation: z.enum(["single", "bulk"]),
});

export interface AssignmentHistoryDeleteResult {
  error?: string;
  success?: string;
  deleted?: number;
}

/**
 * حذف دائمی رکوردهای تاریخچه تکلیف (تکی و گروهی).
 *
 * ۱) نقش و فعال‌بودن کاربر دوباره بررسی می‌شود.
 * ۲) شناسه‌ها با Zod اعتبارسنجی و محدود می‌شوند.
 * ۳) مجموعه رکوردهای مجاز برای همین کاربر خوانده می‌شود؛ اگر حتی یک شناسه
 *    خارج از محدوده باشد کل عملیات رد می‌شود (بدون حذف جزئی).
 * ۴) فقط ردیف‌های AuditLog حذف می‌شوند؛ هیچ Cascade‌ای وجود ندارد.
 * ۵) سابقه حذف در AppSetting و Audit Log (هر دو داخل همان تراکنش) ثبت می‌شود.
 */
export async function deleteAssignmentHistoryRows(input: {
  actor: { id: number; fullName: string; role: string; isActive: boolean };
  ids: number[];
  operation: "single" | "bulk";
}): Promise<AssignmentHistoryDeleteResult> {
  const actor = input.actor;
  if (
    !actor ||
    !actor.isActive ||
    (actor.role !== "ADMIN" && actor.role !== "TEACHER")
  ) {
    return { error: "فقط مدیر یا مدرس مجاز به حذف تاریخچه تکلیف است." };
  }

  const parsed = deleteSchema.safeParse({
    ids: Array.isArray(input.ids) ? input.ids : [],
    operation: input.operation,
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "درخواست نامعتبر است." };
  }

  const uniqueIds = [...new Set(parsed.data.ids)];
  const ids = await scopedAssignmentIds({
    role: actor.role as "ADMIN" | "TEACHER",
    actorId: actor.id,
  });

  try {
    const outcome = await db.$transaction(async (tx) => {
      const rows = await tx.auditLog.findMany({
        where: {
          id: { in: uniqueIds },
          entityType: "Assignment",
          ...(ids ? { entityId: { in: ids } } : {}),
        },
        select: { id: true, action: true, entityId: true, createdAt: true },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      });

      // جلوگیری از حذف جزئی/IDOR: همه انتخاب‌ها باید در محدوده مجاز باشند
      if (rows.length !== uniqueIds.length) {
        return { forbidden: true as const, deleted: 0 };
      }

      const removed = await tx.auditLog.deleteMany({
        where: { id: { in: rows.map((row) => row.id) } },
      });

      if (removed.count > 0) {
        const at = new Date();
        const key = `${ASSIGNMENT_HISTORY_DELETION_KEY_PREFIX}${at.toISOString()}-${randomUUID().slice(0, 8)}`;
        await tx.appSetting.create({
          data: {
            key,
            value: JSON.stringify({
              kind: "ASSIGNMENT_HISTORY_DELETE",
              scope: "ASSIGNMENT",
              operation: parsed.data.operation,
              actorId: actor.id,
              actorName: actor.fullName,
              at: at.toISOString(),
              count: rows.length,
              records: rows.map((row) => ({
                id: row.id,
                action: row.action,
                assignmentId: row.entityId,
                createdAt: row.createdAt.toISOString(),
              })),
            }),
          },
        });

        // ثبت در Audit Log عمومی؛ چون entityType آن «AuditLog» است در فهرست
        // تاریخچه تکالیف دیده نمی‌شود و از همان‌جا قابل حذف نیست.
        await tx.auditLog.create({
          data: {
            actorId: actor.id,
            actorName: actor.fullName,
            action: "ASSIGNMENT_HISTORY_DELETED",
            entityType: "AuditLog",
            entityId: null,
            details: JSON.stringify({
              operation: parsed.data.operation,
              count: rows.length,
              recordIds: rows.map((row) => row.id),
              note: "فقط سابقه حذف شد؛ تکلیف، پاسخ، نمره و فایل‌ها دست‌نخورده‌اند",
            }),
          },
        });
      }

      return { forbidden: false as const, deleted: removed.count };
    });

    if (outcome.forbidden) {
      return {
        error:
          "برخی رکوردهای انتخاب‌شده در محدوده دسترسی شما نیستند؛ هیچ تغییری ثبت نشد.",
      };
    }

    if (outcome.deleted === 0) {
      return { error: "رکوردی برای حذف پیدا نشد؛ احتمالاً پیش‌تر حذف شده است." };
    }

    return {
      success: `${faNumber(outcome.deleted)} رکورد سابقه حذف شد؛ تکلیف، پاسخ هنرجو، نمره و فایل‌ها دست‌نخورده ماندند.`,
      deleted: outcome.deleted,
    };
  } catch (error) {
    console.error(
      "[assignment-history-delete]",
      error instanceof Error ? error.message : error
    );
    return { error: "حذف سابقه ناموفق بود؛ هیچ تغییری ثبت نشد." };
  }
}
