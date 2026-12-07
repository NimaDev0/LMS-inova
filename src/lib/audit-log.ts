/**
 * آپدیت ۱۵ — ابزارهای Audit Log گیمیفیکیشن (صفحه‌بندی سمت سرور + سابقه حذف)
 *
 * - صفحه‌بندی همیشه سمت سرور است: هر صفحه ۱۰ رکورد با skip/take خوانده می‌شود؛
 *   تعداد کل با یک `count` جداگانه به دست می‌آید (بدون دریافت کل رکوردها).
 * - ترتیب: جدیدترین‌ها اول، و در صورت یکسان بودن `createdAt` شناسه بزرگ‌تر
 *   (جدیدتر) اول می‌آید تا ترتیب پایدار بماند.
 * - سابقه حذف در جدول «AppSetting» (مستقل از AuditLog و بدون هیچ صفحه‌ای برای
 *   حذف آن) به‌صورت افزودنی ثبت می‌شود؛ بنابراین با همین قابلیت قابل پاک‌شدن
 *   نیست. هیچ Migration یا جدول جدیدی برای این کار لازم نشد.
 */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { faNumber } from "@/lib/utils";
import {
  AUDIT_LOG_DELETE_LIMIT,
  AUDIT_LOG_PAGE_SIZE,
  auditLogPageHref,
} from "@/lib/audit-log-shared";

export { AUDIT_LOG_DELETE_LIMIT, AUDIT_LOG_PAGE_SIZE, auditLogPageHref };

/** پیشوند کلید سابقه حذف در AppSetting */
export const AUDIT_DELETION_KEY_PREFIX = "audit.deletion.";

const pageSchema = z.coerce.number().int().min(1).max(1_000_000);

/** شماره صفحه معتبر از پارامتر آدرس — هر ورودی نامعتبر به صفحه ۱ برمی‌گردد */
export function parseAuditLogPage(value: string | string[] | undefined): number {
  const raw = Array.isArray(value) ? value[0] : value;
  const parsed = pageSchema.safeParse(raw);
  return parsed.success ? parsed.data : 1;
}

/** محدودکردن صفحه به بازه معتبر (اگر صفحه جاری حذف شد، آخرین صفحه معتبر) */
export function clampAuditLogPage(page: number, totalPages: number): number {
  if (!Number.isFinite(page) || page < 1) return 1;
  return Math.min(Math.trunc(page), Math.max(1, totalPages));
}

/**
 * ثبت سابقه حذف در مخزن مستقل (AppSetting) — همیشه داخل همان تراکنش حذف اجرا
 * می‌شود تا اگر حذف انجام نشد، سابقه‌ای هم ساخته نشود و برعکس.
 *
 * هر عملیات یک کلید یکتا دارد؛ بنابراین ثبت افزودنی است و Race Condition
 * (بازنویسی هم‌زمان) رخ نمی‌دهد.
 */
export async function recordAuditLogDeletion(
  tx: Prisma.TransactionClient,
  input: {
    actor: { id: number; fullName: string };
    operation: "single" | "bulk";
    entries: { id: number; action: string; createdAt: Date }[];
  }
): Promise<void> {
  const at = new Date();
  const key = `${AUDIT_DELETION_KEY_PREFIX}${at.toISOString()}-${randomUUID().slice(0, 8)}`;
  const value = JSON.stringify({
    kind: "AUDIT_LOG_DELETE",
    scope: "GAMIFICATION",
    operation: input.operation,
    actorId: input.actor.id,
    actorName: input.actor.fullName,
    at: at.toISOString(),
    count: input.entries.length,
    records: input.entries.map((entry) => ({
      id: entry.id,
      action: entry.action,
      createdAt: entry.createdAt.toISOString(),
    })),
  });

  await tx.appSetting.create({ data: { key, value } });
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
      AUDIT_LOG_DELETE_LIMIT,
      `حداکثر ${faNumber(AUDIT_LOG_DELETE_LIMIT)} سابقه در هر درخواست قابل حذف است.`
    ),
  operation: z.enum(["single", "bulk"]),
});

export interface AuditLogDeleteResult {
  error?: string;
  success?: string;
  /** تعداد رکوردهایی که واقعاً حذف شدند */
  deleted?: number;
}

/**
 * هسته حذف دائمی رکوردهای Audit Log — مستقل از لایه HTTP تا قابل تست باشد.
 *
 * ۱) مجوز نقش دوباره بررسی می‌شود (علاوه بر کنترل اکشن سرور).
 * ۲) شناسه‌ها با Zod اعتبارسنجی می‌شوند و سقف تعداد دارند.
 * ۳) فقط ردیف‌های موجود در همین جدول حذف می‌شوند؛ هیچ Cascade یا حذف وابستگی
 *    انجام نمی‌شود.
 * ۴) سابقه حذف فقط وقتی نوشته می‌شود که واقعاً ردیفی حذف شده باشد و در همان
 *    تراکنش است؛ پس درخواست تکراری/هم‌زمان سابقه جعلی نمی‌سازد.
 */
export async function deleteAuditLogRows(input: {
  actor: { id: number; fullName: string; role: string; isActive: boolean };
  ids: number[];
  operation: "single" | "bulk";
}): Promise<AuditLogDeleteResult> {
  if (!input.actor || input.actor.role !== "ADMIN" || !input.actor.isActive) {
    return { error: "فقط مدیر سامانه مجاز به حذف سابقه تغییرات است." };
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
      const rows = await tx.auditLog.findMany({
        where: { id: { in: uniqueIds } },
        select: { id: true, action: true, createdAt: true },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      });

      if (rows.length === 0) return { deleted: 0 };

      const removed = await tx.auditLog.deleteMany({
        where: { id: { in: rows.map((row) => row.id) } },
      });

      // سابقه مستقل و محافظت‌شده — فقط برای حذف واقعی و در همان تراکنش
      if (removed.count > 0) {
        await recordAuditLogDeletion(tx, {
          actor: input.actor,
          operation: parsed.data.operation,
          entries: rows,
        });
      }

      return { deleted: removed.count };
    });

    if (outcome.deleted === 0) {
      return { error: "سابقه‌ای برای حذف پیدا نشد؛ احتمالاً پیش‌تر حذف شده است." };
    }

    return {
      success: `${faNumber(outcome.deleted)} سابقه تغییر به‌صورت دائمی حذف شد و در سابقه مستقل ثبت گردید.`,
      deleted: outcome.deleted,
    };
  } catch (error) {
    console.error("[audit-log-delete]", error instanceof Error ? error.message : error);
    return { error: "حذف سابقه ناموفق بود. لطفاً دوباره تلاش کنید." };
  }
}
