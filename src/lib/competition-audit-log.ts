/**
 * تاریخچه تغییرات مسابقات (`CompetitionAuditLog`) — صفحه‌بندی سمت سرور + حذف دائمی
 *
 * - هر صفحه ۱۰ رکورد با `skip/take` خوانده می‌شود و تعداد کل با یک `count`
 *   جداگانه به دست می‌آید؛ هیچ‌گاه همه رکوردها به مرورگر فرستاده نمی‌شوند.
 * - ترتیب: جدیدترین‌ها اول و در صورت یکسان بودن `createdAt` شناسه بزرگ‌تر اول
 *   (ترتیب پایدار، بدون تکرار یا جاافتادن رکورد).
 * - حذف فقط ردیف‌های همین جدول را پاک می‌کند. این جدول هیچ جدول وابسته‌ای ندارد
 *   (خودش به Competition/User وابسته است، نه برعکس)؛ برای اطمینان، پیش و پس از
 *   حذف شمارش داده‌های اصلی مسابقات مقایسه می‌شود و در صورت هر اختلاف کل
 *   تراکنش برگشت می‌خورد.
 * - سابقه حذف در جدول `AppSetting` (مستقل و بدون صفحه حذف) و داخل همان تراکنش
 *   ثبت می‌شود.
 */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { faNumber } from "@/lib/utils";
import {
  COMPETITION_AUDIT_DELETE_LIMIT,
  COMPETITION_AUDIT_PAGE_SIZE,
  competitionAuditPageHref,
  competitionAuditTotalPages,
} from "@/lib/competition-audit-log-shared";

export {
  COMPETITION_AUDIT_DELETE_LIMIT,
  COMPETITION_AUDIT_PAGE_SIZE,
  competitionAuditPageHref,
  competitionAuditTotalPages,
};

/** پیشوند کلید سابقه حذف تاریخچه مسابقات در AppSetting */
export const COMPETITION_AUDIT_DELETION_KEY_PREFIX = "competition.audit.deletion.";

const pageSchema = z.coerce.number().int().min(1).max(1_000_000);

/** شماره صفحه معتبر از پارامتر آدرس — هر ورودی نامعتبر به صفحه ۱ برمی‌گردد */
export function parseCompetitionAuditPage(value: string | string[] | undefined): number {
  const raw = Array.isArray(value) ? value[0] : value;
  const parsed = pageSchema.safeParse(raw);
  return parsed.success ? parsed.data : 1;
}

/** محدودکردن صفحه به بازه معتبر (اگر صفحه جاری حذف شد، آخرین صفحه معتبر) */
export function clampCompetitionAuditPage(page: number, totalPages: number): number {
  if (!Number.isFinite(page) || page < 1) return 1;
  return Math.min(Math.trunc(page), Math.max(1, totalPages));
}

export interface CompetitionAuditRowView {
  id: number;
  action: string;
  actorName: string;
  competitionTitle: string | null;
  details: string;
  createdAt: Date;
}

export interface CompetitionAuditPage {
  /** رکوردهای همین صفحه (حداکثر ۱۰ مورد) */
  rows: CompetitionAuditRowView[];
  page: number;
  totalPages: number;
  total: number;
}

/**
 * خواندن یک صفحه از تاریخچه تغییرات — فقط ستون‌های لازم برای نمایش.
 * شمارش کل با `count` و ردیف‌ها با `take/skip` گرفته می‌شوند (بدون N+1).
 */
export async function listCompetitionAuditLogsPage(
  requestedPage: string | string[] | undefined
): Promise<CompetitionAuditPage> {
  const total = await db.competitionAuditLog.count();
  const totalPages = competitionAuditTotalPages(total);
  const page = clampCompetitionAuditPage(parseCompetitionAuditPage(requestedPage), totalPages);

  const rows = await db.competitionAuditLog.findMany({
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * COMPETITION_AUDIT_PAGE_SIZE,
    take: COMPETITION_AUDIT_PAGE_SIZE,
    select: {
      id: true,
      action: true,
      actorName: true,
      details: true,
      createdAt: true,
      competition: { select: { title: true } },
    },
  });

  return {
    total,
    totalPages,
    page,
    rows: rows.map((row) => ({
      id: row.id,
      action: row.action,
      actorName: row.actorName,
      competitionTitle: row.competition?.title ?? null,
      details: row.details,
      createdAt: row.createdAt,
    })),
  };
}

/**
 * شمارش داده‌های اصلی مسابقات — پیش/پس از حذف مقایسه می‌شود.
 * حذف تاریخچه نباید هیچ‌کدام از این‌ها را تغییر دهد.
 */
async function competitionDataSnapshot(tx: Prisma.TransactionClient) {
  return {
    competitions: await tx.competition.count(),
    files: await tx.competitionFile.count(),
    participants: await tx.competitionParticipant.count(),
    submissions: await tx.competitionSubmission.count(),
    versions: await tx.competitionSubmissionVersion.count(),
    judgments: await tx.competitionJudgment.count(),
    scores: await tx.competitionScore.count(),
    notifications: await tx.notification.count(),
  };
}

function sameSnapshot(
  before: Awaited<ReturnType<typeof competitionDataSnapshot>>,
  after: Awaited<ReturnType<typeof competitionDataSnapshot>>
): boolean {
  return (Object.keys(before) as (keyof typeof before)[]).every(
    (key) => before[key] === after[key]
  );
}

/** ثبت سابقه حذف در مخزن مستقل — همیشه داخل همان تراکنش حذف */
async function recordCompetitionAuditDeletion(
  tx: Prisma.TransactionClient,
  input: {
    actor: { id: number; fullName: string };
    operation: "single" | "bulk";
    entries: { id: number; action: string; competitionId: number | null; createdAt: Date }[];
  }
): Promise<void> {
  const at = new Date();
  const key = `${COMPETITION_AUDIT_DELETION_KEY_PREFIX}${at.toISOString()}-${randomUUID().slice(0, 8)}`;
  const value = JSON.stringify({
    kind: "COMPETITION_AUDIT_LOG_DELETE",
    scope: "COMPETITION",
    operation: input.operation,
    actorId: input.actor.id,
    actorName: input.actor.fullName,
    at: at.toISOString(),
    count: input.entries.length,
    records: input.entries.map((entry) => ({
      id: entry.id,
      action: entry.action,
      competitionId: entry.competitionId,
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
      COMPETITION_AUDIT_DELETE_LIMIT,
      `حداکثر ${faNumber(COMPETITION_AUDIT_DELETE_LIMIT)} سابقه در هر درخواست قابل حذف است.`
    ),
  operation: z.enum(["single", "bulk"]),
});

export interface CompetitionAuditDeleteResult {
  error?: string;
  success?: string;
  /** تعداد رکوردهایی که واقعاً حذف شدند */
  deleted?: number;
}

/**
 * هسته حذف دائمی رکوردهای تاریخچه مسابقات — مستقل از لایه HTTP تا قابل تست باشد.
 *
 * ۱) مجوز نقش دوباره بررسی می‌شود (علاوه بر کنترل اکشن سرور).
 * ۲) شناسه‌ها با Zod اعتبارسنجی می‌شوند، تکراری‌ها یکتا و تعداد محدود می‌شود.
 * ۳) فقط ردیف‌های موجود در همین جدول حذف می‌شوند؛ هر شناسه‌ای که در این جدول
 *    نباشد (IDOR یا شناسه جعلی) هیچ اثری ندارد.
 * ۴) پیش/پس از حذف، شمارش داده‌های اصلی مسابقات مقایسه می‌شود و در صورت اختلاف
 *    تراکنش برگشت می‌خورد.
 * ۵) سابقه حذف فقط وقتی نوشته می‌شود که واقعاً ردیفی حذف شده باشد.
 */
export async function deleteCompetitionAuditLogRows(input: {
  actor: { id: number; fullName: string; role: string; isActive: boolean };
  ids: number[];
  operation: "single" | "bulk";
}): Promise<CompetitionAuditDeleteResult> {
  if (!input.actor || input.actor.role !== "ADMIN" || !input.actor.isActive) {
    return { error: "فقط مدیر سامانه مجاز به حذف تاریخچه تغییرات مسابقات است." };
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
      const before = await competitionDataSnapshot(tx);

      const rows = await tx.competitionAuditLog.findMany({
        where: { id: { in: uniqueIds } },
        select: { id: true, action: true, competitionId: true, createdAt: true },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      });

      if (rows.length === 0) return { deleted: 0 };

      const removed = await tx.competitionAuditLog.deleteMany({
        where: { id: { in: rows.map((row) => row.id) } },
      });

      const after = await competitionDataSnapshot(tx);
      if (!sameSnapshot(before, after)) {
        throw new Error("COMPETITION_AUDIT_DEPENDENCY_VIOLATION");
      }

      // سابقه مستقل و محافظت‌شده — فقط برای حذف واقعی و در همان تراکنش
      if (removed.count > 0) {
        await recordCompetitionAuditDeletion(tx, {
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
      success: `${faNumber(outcome.deleted)} رکورد تاریخچه تغییرات به‌صورت دائمی حذف شد؛ داده‌های اصلی مسابقات دست‌نخورده ماند.`,
      deleted: outcome.deleted,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message === "COMPETITION_AUDIT_DEPENDENCY_VIOLATION") {
      console.error("[competition-audit-delete] dependency check failed");
      return {
        error:
          "حذف متوقف شد: شمارش داده‌های اصلی مسابقات تغییر کرد. هیچ رکوردی حذف نشد.",
      };
    }
    console.error("[competition-audit-delete]", message);
    return { error: "حذف سابقه تغییرات ناموفق بود. لطفاً دوباره تلاش کنید." };
  }
}
