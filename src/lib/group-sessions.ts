/**
 * لودر سمت سرور جلسات گروه‌محور
 *
 * - فهرست گروه‌ها فقط با یک کوئری و شمارش جلسات با یک کوئری تجمیعی (`groupBy`)
 *   خوانده می‌شود؛ N+1 رخ نمی‌دهد.
 * - جلسات هر گروه با Cursor پایدار `(sortOrder, id)` و حداکثر ۶ مورد در هر بار
 *   خوانده می‌شوند؛ هیچ‌گاه همه جلسات یک دوره یک‌جا دریافت نمی‌شود.
 * - دامنه دسترسی مدرس در همین لودر اعمال می‌شود: فقط گروه‌های تخصیص‌یافته.
 */
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import {
  GROUP_SESSION_PAGE_SIZE,
  encodeSessionCursor,
  type GroupSessionChunk,
  type GroupSessionInitial,
  type GroupSessionRow,
  type SessionCursor,
  type SessionGroupRow,
} from "@/lib/group-sessions-types";

export interface SessionGroupOverview {
  course: { id: number; title: string };
  groups: SessionGroupRow[];
}

/**
 * بررسی دسترسی به یک گروه مشخص برای جلسات:
 * - ادمین: هر گروه متعلق به همان دوره
 * - مدرس: فقط گروهی که تخصیص دقیق (courseId, groupId) دارد
 * - سایر نقش‌ها: رد
 */
export async function findAccessibleSessionGroup(input: {
  userId: number;
  role: string;
  courseId: number;
  groupId: number;
}): Promise<boolean> {
  if (input.role !== "ADMIN" && input.role !== "TEACHER") return false;
  if (
    !Number.isInteger(input.courseId) ||
    input.courseId <= 0 ||
    !Number.isInteger(input.groupId) ||
    input.groupId <= 0
  ) {
    return false;
  }

  const group = await db.courseGroup.findFirst({
    where: {
      id: input.groupId,
      courseId: input.courseId,
      ...(input.role === "TEACHER"
        ? { teacherCourses: { some: { teacherId: input.userId } } }
        : {}),
    },
    select: { id: true },
  });
  return Boolean(group);
}

/**
 * دوره + گروه‌های مجاز + تعداد جلسه هر گروه.
 * برای مدرس فقط گروه‌های تخصیص‌یافته به خودش برمی‌گردد.
 */
export async function loadSessionGroupOverview(input: {
  courseId: number;
  teacherId?: number;
}): Promise<SessionGroupOverview | null> {
  const { courseId, teacherId } = input;

  const groupWhere: Prisma.CourseGroupWhereInput = {
    courseId,
    ...(teacherId ? { teacherCourses: { some: { teacherId } } } : {}),
  };

  // دو کوئری موازی: دوره + گروه‌ها. تعداد جلسه هر گروه با `_count` در همان
  // کوئری گروه‌ها به‌صورت تجمیعی می‌آید (بدون N+1 و بدون کوئری جداگانه).
  const [course, groups] = await Promise.all([
    db.course.findFirst({
      where: {
        id: courseId,
        ...(teacherId ? { teacherCourses: { some: { teacherId } } } : {}),
      },
      select: { id: true, title: true },
    }),
    db.courseGroup.findMany({
      where: groupWhere,
      orderBy: [{ letter: "asc" }, { term: "asc" }, { code: "asc" }, { id: "asc" }],
      select: {
        id: true,
        code: true,
        isActive: true,
        _count: { select: { sessions: true } },
      },
    }),
  ]);

  if (!course) return null;

  return {
    course,
    groups: groups.map((group) => ({
      id: group.id,
      code: group.code,
      isActive: group.isActive,
      sessionCount: group._count.sessions,
    })),
  };
}

type SessionSelectRow = {
  id: number;
  title: string;
  description: string;
  category: string | null;
  sortOrder: number;
  groupId: number | null;
  createdAt: Date;
  _count: { materials: number };
  attendance: { _count: { positives: number } } | null;
};

/** خواندن یک بازه جلسه با Cursor؛ یک مورد اضافه برای تشخیص وجود ادامه */
async function fetchSessionRows(input: {
  courseId: number;
  groupId: number;
  cursor: SessionCursor | null;
}): Promise<SessionSelectRow[]> {
  const where: Prisma.SessionWhereInput = {
    courseId: input.courseId,
    groupId: input.groupId,
  };

  if (input.cursor) {
    where.OR = [
      { sortOrder: { gt: input.cursor.sortOrder } },
      { sortOrder: input.cursor.sortOrder, id: { gt: input.cursor.id } },
    ];
  }

  return db.session.findMany({
    where,
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    take: GROUP_SESSION_PAGE_SIZE + 1,
    select: {
      id: true,
      title: true,
      description: true,
      category: true,
      sortOrder: true,
      groupId: true,
      createdAt: true,
      _count: { select: { materials: true } },
      attendance: { select: { _count: { select: { positives: true } } } },
    },
  });
}

function toRow(row: SessionSelectRow): GroupSessionRow {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    category: row.category,
    sortOrder: row.sortOrder,
    groupId: row.groupId,
    materialsCount: row._count.materials,
    positiveCount: row.attendance?._count.positives ?? 0,
    createdAt: row.createdAt.toISOString(),
  };
}

/** تقسیم ردیف‌ها به بازه ۶تایی و Cursor بعدی */
function toChunk(rows: SessionSelectRow[]): GroupSessionChunk {
  const hasMore = rows.length > GROUP_SESSION_PAGE_SIZE;
  const pageRows = hasMore ? rows.slice(0, GROUP_SESSION_PAGE_SIZE) : rows;
  const last = pageRows[pageRows.length - 1];
  return {
    sessions: pageRows.map(toRow),
    nextCursor:
      hasMore && last
        ? encodeSessionCursor({ sortOrder: last.sortOrder, id: last.id })
        : null,
  };
}

/**
 * بازه نخست جلسات یک گروه + تعداد کل + دسته‌بندی‌های همان گروه.
 * سه کوئری موازی؛ هیچ کوئری وابسته‌ای داخل حلقه اجرا نمی‌شود.
 */
export async function loadGroupSessionsInitial(input: {
  courseId: number;
  groupId: number;
  knownTotal?: number;
}): Promise<GroupSessionInitial> {
  const [total, rows, categoryRows] = await Promise.all([
    input.knownTotal ?? db.session.count({
      where: { courseId: input.courseId, groupId: input.groupId },
    }),
    fetchSessionRows({ ...input, cursor: null }),
    db.session.findMany({
      where: {
        courseId: input.courseId,
        groupId: input.groupId,
        category: { not: null },
      },
      distinct: ["category"],
      select: { category: true },
      orderBy: { category: "asc" },
    }),
  ]);

  return {
    ...toChunk(rows),
    total,
    categories: categoryRows
      .map((row) => row.category?.trim())
      .filter((value): value is string => Boolean(value)),
  };
}

/** بازه بعدی جلسات یک گروه؛ فقط ردیف‌های بعد از Cursor خوانده می‌شوند */
export async function loadGroupSessionsMore(input: {
  courseId: number;
  groupId: number;
  cursor: SessionCursor;
}): Promise<GroupSessionChunk> {
  const rows = await fetchSessionRows(input);
  return toChunk(rows);
}
