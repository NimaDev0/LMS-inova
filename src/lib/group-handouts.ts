/**
 * لودر سمت سرور جزوه‌های گروه‌محور
 *
 * - جزوه‌ها از مسیر رابطه Session به گروه محدود می‌شوند؛ هیچ جزوه‌ای از گروه
 *   یا دوره دیگر خوانده نمی‌شود.
 * - ترتیب بر اساس جلسه (sortOrder، شناسه جلسه) و سپس شناسه جزوه است و
 *   صفحه‌بندی با Cursor پایدار `(sessionSortOrder, sessionId, materialId)`
 *   و حداکثر ۶ مورد در هر بار انجام می‌شود.
 * - فقط ستون‌های لازم برای نمایش انتخاب می‌شوند؛ مسیر فیزیکی فایل و
 *   اطلاعات حساس هنرجویان خوانده نمی‌شود.
 */
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import {
  GROUP_HANDOUT_PAGE_SIZE,
  encodeHandoutCursor,
  type GroupHandoutChunk,
  type GroupHandoutInitial,
  type GroupHandoutRow,
  type HandoutCursor,
} from "@/lib/group-handouts-types";

type HandoutSelectRow = {
  id: number;
  sessionId: number;
  title: string;
  description: string;
  category: string | null;
  type: string;
  originalFileName: string | null;
  externalUrl: string | null;
  fileSize: number | null;
  mimeType: string | null;
  createdAt: Date;
  session: { title: string; sortOrder: number };
};

/** خواندن یک بازه جزوه با Cursor؛ یک مورد اضافه برای تشخیص وجود ادامه */
async function fetchHandoutRows(input: {
  courseId: number;
  groupId: number;
  cursor: HandoutCursor | null;
}): Promise<HandoutSelectRow[]> {
  const scope = { courseId: input.courseId, groupId: input.groupId };
  const where: Prisma.MaterialWhereInput = { session: scope };

  if (input.cursor) {
    const { sessionSortOrder, sessionId, materialId } = input.cursor;
    where.OR = [
      { session: { ...scope, sortOrder: { gt: sessionSortOrder } } },
      {
        session: { ...scope, sortOrder: sessionSortOrder },
        sessionId: { gt: sessionId },
      },
      {
        session: { ...scope, sortOrder: sessionSortOrder },
        sessionId,
        id: { gt: materialId },
      },
    ];
  }

  return db.material.findMany({
    where,
    orderBy: [{ session: { sortOrder: "asc" } }, { sessionId: "asc" }, { id: "asc" }],
    take: GROUP_HANDOUT_PAGE_SIZE + 1,
    select: {
      id: true,
      sessionId: true,
      title: true,
      description: true,
      category: true,
      type: true,
      originalFileName: true,
      externalUrl: true,
      fileSize: true,
      mimeType: true,
      createdAt: true,
      session: { select: { title: true, sortOrder: true } },
    },
  });
}

function toRow(row: HandoutSelectRow): GroupHandoutRow {
  return {
    id: row.id,
    sessionId: row.sessionId,
    sessionTitle: row.session.title,
    sessionSortOrder: row.session.sortOrder,
    title: row.title,
    description: row.description,
    category: row.category,
    type: row.type,
    originalFileName: row.originalFileName,
    externalUrl: row.externalUrl,
    fileSize: row.fileSize,
    mimeType: row.mimeType,
    createdAt: row.createdAt.toISOString(),
  };
}

/** تقسیم ردیف‌ها به بازه ۶تایی و Cursor بعدی */
function toChunk(rows: HandoutSelectRow[]): GroupHandoutChunk {
  const hasMore = rows.length > GROUP_HANDOUT_PAGE_SIZE;
  const pageRows = hasMore ? rows.slice(0, GROUP_HANDOUT_PAGE_SIZE) : rows;
  const last = pageRows[pageRows.length - 1];
  return {
    handouts: pageRows.map(toRow),
    nextCursor:
      hasMore && last
        ? encodeHandoutCursor({
            sessionSortOrder: last.session.sortOrder,
            sessionId: last.sessionId,
            materialId: last.id,
          })
        : null,
  };
}

/**
 * بازه نخست جزوه‌های یک گروه + تعداد کل + گزینه‌های جلسه (فقط شناسه/عنوان).
 * سه کوئری موازی؛ هیچ کوئری وابسته‌ای داخل حلقه اجرا نمی‌شود.
 */
export async function loadGroupHandoutsInitial(input: {
  courseId: number;
  groupId: number;
}): Promise<GroupHandoutInitial> {
  const scope = { courseId: input.courseId, groupId: input.groupId };
  const [total, rows, sessionRows] = await Promise.all([
    db.material.count({ where: { session: scope } }),
    fetchHandoutRows({ ...input, cursor: null }),
    db.session.findMany({
      where: scope,
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
      select: { id: true, title: true, sortOrder: true },
    }),
  ]);

  return {
    ...toChunk(rows),
    total,
    sessions: sessionRows,
  };
}

/** بازه بعدی جزوه‌های یک گروه؛ فقط ردیف‌های بعد از Cursor خوانده می‌شوند */
export async function loadGroupHandoutsMore(input: {
  courseId: number;
  groupId: number;
  cursor: HandoutCursor;
}): Promise<GroupHandoutChunk> {
  const rows = await fetchHandoutRows(input);
  return toChunk(rows);
}
