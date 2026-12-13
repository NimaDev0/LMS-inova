/**
 * آپدیت ۱۷.۱ — فهرست مدیریت تکالیف (سمت سرور)
 *
 * - صفحه‌بندی واقعی در دیتابیس: یک `count` + `skip/take` برای ۱۰ تکلیف هر صفحه.
 * - فیلتر وضعیت زمانی در خود دیتابیس ترجمه می‌شود (نه فیلتر در حافظه) تا
 *   صفحه‌بندی درست بماند.
 * - برای هر صفحه فقط دو کوئری تجمیعی کوچک اجرا می‌شود (شمارش پاسخ‌ها به تفکیک
 *   وضعیت و شناسایی ارسال دیرهنگام)؛ هیچ پاسخ/نسخه‌ای با تکلیف‌ها بارگذاری
 *   نمی‌شود و N+1 رخ نمی‌دهد.
 * - حذف تکلیف فقط وقتی انجام می‌شود که هیچ داده وابسته‌ای (پاسخ، ارزیابی،
 *   نمره، سابقه امتیاز، فایل) نداشته باشد؛ در غیر این صورت جلوی حذف گرفته و
 *   دلیل گزارش می‌شود. هیچ بازسازی امتیاز/Badge/رتبه اجرا نمی‌شود.
 */
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { assignmentState } from "@/lib/assignments";
import { faNumber } from "@/lib/utils";
import {
  ASSIGNMENT_DELETE_LIMIT,
  ASSIGNMENT_PAGE_SIZE,
  assignmentTotalPages,
  type ManagedAssignmentStatus,
} from "@/lib/assignment-admin-shared";

const pageSchema = z.coerce.number().int().min(1).max(1_000_000);

/** شماره صفحه معتبر از پارامتر آدرس */
export function parseAssignmentPage(value: string | string[] | undefined): number {
  const raw = Array.isArray(value) ? value[0] : value;
  const parsed = pageSchema.safeParse(raw);
  return parsed.success ? parsed.data : 1;
}

/** محدودکردن صفحه به بازه معتبر */
export function clampAssignmentPage(page: number, totalPages: number): number {
  if (!Number.isFinite(page) || page < 1) return 1;
  return Math.min(Math.trunc(page), Math.max(1, totalPages));
}

export interface ManagedAssignmentWhereInput {
  /** دامنه پایه: دوره/مالکیت + جست‌وجو + آرشیو (مبنای آمار) */
  base: Prisma.AssignmentWhereInput;
  /** دامنه فهرست: پایه + فیلتر وضعیت زمانی */
  list: Prisma.AssignmentWhereInput;
}

/**
 * ترجمه فیلترهای صفحه به شرط Prisma.
 *
 * `courseId` فقط اگر در محدوده مجاز باشد اعمال می‌شود؛ برای مدرس، محدوده از
 * `courseIds` می‌آید و درخواست دستکاری‌شده نمی‌تواند دوره دیگری را ببیند.
 */
export function buildManagedAssignmentWhere(input: {
  courseIds: number[];
  /** دامنه گروه مدرس؛ برای ادمین خالی می‌ماند */
  groupIds?: number[] | null;
  q?: string;
  courseId?: number | null;
  groupId?: number | null;
  status: ManagedAssignmentStatus;
  now?: Date;
}): ManagedAssignmentWhereInput {
  const now = input.now ?? new Date();
  const q = input.q?.trim();
  const courseId =
    input.courseId && input.courseIds.includes(input.courseId) ? input.courseId : null;

  const and: Prisma.AssignmentWhereInput[] = [];
  if (courseId) and.push({ courseId });
  else and.push({ courseId: { in: input.courseIds } });
  if (input.groupId) {
    and.push({ groupId: input.groupId });
  } else if (input.groupIds && input.groupIds.length > 0) {
    and.push({ groupId: { in: input.groupIds } });
  }
  if (q) {
    and.push({ OR: [{ title: { contains: q } }, { description: { contains: q } }] });
  }
  and.push(
    input.status === "archived" ? { isArchived: true } : { isArchived: false }
  );

  const base: Prisma.AssignmentWhereInput = { AND: and };

  const stateAnd: Prisma.AssignmentWhereInput[] = [...and];
  if (input.status === "open") {
    stateAnd.push({ isActive: true, publishedAt: { lte: now }, dueAt: { gte: now } });
  } else if (input.status === "upcoming") {
    stateAnd.push({ isActive: true, publishedAt: { gt: now } });
  } else if (input.status === "closed") {
    stateAnd.push({
      OR: [{ isActive: false }, { publishedAt: { lte: now }, dueAt: { lt: now } }],
    });
  }

  return {
    base,
    list: stateAnd === and ? base : { AND: stateAnd },
  };
}

export interface ManagedAssignmentItem {
  id: number;
  title: string;
  description: string;
  courseTitle: string;
  groupCode: string | null;
  creatorName: string | null;
  state: "UPCOMING" | "OPEN" | "CLOSED";
  isActive: boolean;
  isArchived: boolean;
  dueAt: Date;
  maxScore: number;
  submissionsCount: number;
  pendingCount: number;
  revisionCount: number;
  hasLate: boolean;
}

export interface ManagedAssignmentListResult {
  items: ManagedAssignmentItem[];
  total: number;
  totalPages: number;
  page: number;
}

/** خواندن یک صفحه از فهرست تکالیف — فقط ستون‌های لازم برای همین فهرست */
export async function listManagedAssignments(input: {
  where: Prisma.AssignmentWhereInput;
  page?: number;
}): Promise<ManagedAssignmentListResult> {
  const total = await db.assignment.count({ where: input.where });
  const totalPages = assignmentTotalPages(total);
  const page = clampAssignmentPage(input.page ?? 1, totalPages);

  const rows = await db.assignment.findMany({
    where: input.where,
    orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * ASSIGNMENT_PAGE_SIZE,
    take: ASSIGNMENT_PAGE_SIZE,
    select: {
      id: true,
      title: true,
      description: true,
      isActive: true,
      isArchived: true,
      publishedAt: true,
      dueAt: true,
      maxScore: true,
      course: { select: { title: true } },
      group: { select: { code: true } },
      createdBy: { select: { fullName: true } },
    },
  });

  const ids = rows.map((row) => row.id);
  const submissionCounts = new Map<string, number>();
  const lateIds = new Set<number>();

  if (ids.length > 0) {
    const [grouped, lateRows] = await Promise.all([
      db.submission.groupBy({
        by: ["assignmentId", "status"],
        where: { assignmentId: { in: ids } },
        _count: { _all: true },
      }),
      db.submission.findMany({
        where: { assignmentId: { in: ids }, versions: { some: { isLate: true } } },
        select: { assignmentId: true },
        distinct: ["assignmentId"],
      }),
    ]);

    for (const row of grouped) {
      submissionCounts.set(`${row.assignmentId}:${row.status}`, row._count._all);
    }
    for (const row of lateRows) lateIds.add(row.assignmentId);
  }

  return {
    total,
    totalPages,
    page,
    items: rows.map((row) => {
      const pendingCount = submissionCounts.get(`${row.id}:SUBMITTED`) ?? 0;
      const revisionCount = submissionCounts.get(`${row.id}:NEEDS_REVISION`) ?? 0;
      const evaluatedCount = submissionCounts.get(`${row.id}:EVALUATED`) ?? 0;
      return {
        id: row.id,
        title: row.title,
        description: row.description,
        courseTitle: row.course.title,
        groupCode: row.group?.code ?? null,
        creatorName: row.createdBy?.fullName ?? null,
        state: assignmentState({
          publishedAt: row.publishedAt,
          dueAt: row.dueAt,
          isActive: row.isActive,
          isArchived: row.isArchived,
        }),
        isActive: row.isActive,
        isArchived: row.isArchived,
        dueAt: row.dueAt,
        maxScore: row.maxScore,
        submissionsCount: pendingCount + revisionCount + evaluatedCount,
        pendingCount,
        revisionCount,
        hasLate: lateIds.has(row.id),
      };
    }),
  };
}

export interface AssignmentSummary {
  activeCount: number;
  pending: number;
  revision: number;
  evaluated: number;
}

/** آمار بالای صفحه — با دو کوئری تجمیعی، مستقل از تعداد تکلیف‌های هر صفحه */
export async function getAssignmentSummary(input: {
  base: Prisma.AssignmentWhereInput;
  now?: Date;
}): Promise<AssignmentSummary> {
  const now = input.now ?? new Date();
  const [activeCount, grouped] = await Promise.all([
    db.assignment.count({
      where: { AND: [input.base, { isActive: true, publishedAt: { lte: now } }] },
    }),
    db.submission.groupBy({
      by: ["status"],
      where: { assignment: input.base },
      _count: { _all: true },
    }),
  ]);

  let pending = 0;
  let revision = 0;
  let evaluated = 0;
  for (const row of grouped) {
    if (row.status === "SUBMITTED") pending = row._count._all;
    else if (row.status === "NEEDS_REVISION") revision = row._count._all;
    else if (row.status === "EVALUATED") evaluated = row._count._all;
  }

  return { activeCount, pending, revision, evaluated };
}

const deleteSchema = z.object({
  ids: z
    .array(
      z
        .number({ invalid_type_error: "شناسه تکلیف نامعتبر است." })
        .int("شناسه تکلیف نامعتبر است.")
        .positive("شناسه تکلیف نامعتبر است.")
    )
    .min(1, "حداقل یک تکلیف را انتخاب کنید.")
    .max(
      ASSIGNMENT_DELETE_LIMIT,
      `حداکثر ${faNumber(ASSIGNMENT_DELETE_LIMIT)} تکلیف در هر درخواست قابل حذف است.`
    ),
  operation: z.enum(["single", "bulk"]),
});

export interface AssignmentDeleteBlocked {
  id: number;
  title: string;
  reason: string;
}

export interface AssignmentDeleteResult {
  error?: string;
  success?: string;
  deleted?: number;
  /** تکالیفی که به دلیل وجود داده وابسته حذف نشدند */
  blocked?: AssignmentDeleteBlocked[];
}

/**
 * حذف دائمی تکلیف (تکی و گروهی) با کنترل وابستگی.
 *
 * قواعد:
 *  - نقش و محدوده دوره‌ها دوباره سمت سرور بررسی می‌شود (ضد IDOR). مدرس فقط
 *    تکالیف دوره‌های خودش را می‌تواند حذف کند.
 *  - اگر تکلیف پاسخ، ارزیابی/بازخورد، نمره ثبت‌شده، سابقه امتیاز یا فایل
 *    راهنما داشته باشد، حذف نمی‌شود و دلیل گزارش می‌گردد (اطلاعات و فایل‌های
 *    هنرجویان و امتیازها هرگز از بین نمی‌روند).
 *  - حذف تکلیف بدون داده وابسته هیچ بازسازی امتیاز/Badge/رتبه‌ای اجرا نمی‌کند؛
 *    رکوردهای ScoreHistory و امتیاز تکالیف دیگر دست‌نخورده می‌مانند.
 *  - بررسی وابستگی و حذف داخل یک تراکنش انجام می‌شود تا شرط مسابقه‌ای رخ ندهد.
 */
export async function deleteAssignments(input: {
  actor: { id: number; fullName: string; role: string; isActive: boolean };
  ids: number[];
  operation: "single" | "bulk";
}): Promise<AssignmentDeleteResult> {
  const actor = input.actor;
  if (!actor || !actor.isActive || (actor.role !== "ADMIN" && actor.role !== "TEACHER")) {
    return { error: "فقط مدیر یا مدرس مجاز به حذف تکلیف است." };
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
      let courseScope: Prisma.AssignmentWhereInput = {};
      if (actor.role === "TEACHER") {
        const managed = await tx.teacherCourse.findMany({
          where: { teacherId: actor.id },
          select: { courseId: true, groupId: true },
        });
        const scopes = managed.map((row) =>
          row.groupId
            ? { courseId: row.courseId, groupId: row.groupId }
            : { courseId: row.courseId }
        );
        courseScope = scopes.length > 0 ? { OR: scopes } : { courseId: { in: [] } };
      }

      const rows = await tx.assignment.findMany({
        where: { id: { in: uniqueIds }, ...courseScope },
        select: {
          id: true,
          title: true,
          _count: { select: { submissions: true, scores: true, attachments: true } },
        },
      });

      if (rows.length !== uniqueIds.length) {
        return { forbidden: true as const, deleted: 0, blocked: [] as AssignmentDeleteBlocked[] };
      }

      const historyGroups = await tx.scoreHistory.groupBy({
        by: ["assignmentId"],
        where: { assignmentId: { in: uniqueIds } },
        _count: { _all: true },
      });
      const historyCount = new Map(
        historyGroups.map((row) => [row.assignmentId, row._count._all] as const)
      );

      const blocked: AssignmentDeleteBlocked[] = [];
      const deletable: typeof rows = [];

      for (const row of rows) {
        const reasons: string[] = [];
        if (row._count.submissions > 0) reasons.push("پاسخ/ارزیابی هنرجو");
        if (row._count.scores > 0) reasons.push("نمره ثبت‌شده");
        if ((historyCount.get(row.id) ?? 0) > 0) reasons.push("سابقه امتیاز");
        if (row._count.attachments > 0) reasons.push("فایل راهنما");

        if (reasons.length > 0) {
          blocked.push({
            id: row.id,
            title: row.title,
            reason: `دارای ${reasons.join("، ")}`,
          });
        } else {
          deletable.push(row);
        }
      }

      if (deletable.length > 0) {
        await tx.assignment.deleteMany({
          where: { id: { in: deletable.map((row) => row.id) } },
        });

        for (const row of deletable) {
          await tx.auditLog.create({
            data: {
              actorId: actor.id,
              actorName: actor.fullName,
              action: "ASSIGNMENT_DELETED",
              entityType: "Assignment",
              entityId: row.id,
              details: JSON.stringify({
                title: row.title,
                operation: parsed.data.operation,
                note: "بدون داده وابسته حذف شد؛ امتیازها و رتبه‌ها بازسازی نشدند",
              }),
            },
          });
        }
      }

      return {
        forbidden: false as const,
        deleted: deletable.length,
        blocked,
      };
    });

    if (outcome.forbidden) {
      return {
        error: "برخی تکالیف انتخاب‌شده در محدوده دسترسی شما نیستند؛ هیچ تغییری ثبت نشد.",
      };
    }

    if (outcome.deleted === 0) {
      return {
        error: outcome.blocked.length
          ? "هیچ تکلیفی حذف نشد؛ تکالیف انتخاب‌شده داده وابسته دارند."
          : "تکلیفی برای حذف پیدا نشد؛ احتمالاً پیش‌تر حذف شده است.",
        blocked: outcome.blocked,
      };
    }

    return {
      success:
        outcome.blocked.length > 0
          ? `${faNumber(outcome.deleted)} تکلیف حذف شد. ${faNumber(outcome.blocked.length)} تکلیف به دلیل وجود داده وابسته حذف نشد.`
          : `${faNumber(outcome.deleted)} تکلیف حذف شد؛ امتیازها، Badgeها و رتبه‌های هنرجویان تغییری نکردند.`,
      deleted: outcome.deleted,
      blocked: outcome.blocked,
    };
  } catch (error) {
    console.error("[assignment-delete]", error instanceof Error ? error.message : error);
    return { error: "حذف تکلیف ناموفق بود؛ هیچ تغییری ثبت نشد." };
  }
}
