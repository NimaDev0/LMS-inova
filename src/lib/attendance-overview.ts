/**
 * آپدیت ۱۸ — لایه داده سبک حضور و غیاب (ادمین و مدرس)
 *
 * هدف: صفحه فهرست فقط شمارش و فهرست صفحه‌جاری را می‌خواند؛ جلسات، هنرجویان و
 * سوابق فقط پس از ورود به دوره/جلسه بارگذاری می‌شوند.
 *
 * - همه صفحه‌بندی‌ها سمت سرور و در دیتابیس با `count` + `skip/take` هستند.
 * - هیچ فهرست کاملی از جلسات/سوابق در بارگذاری اولیه خوانده نمی‌شود.
 * - آمار بالای صفحه با چند کوئری تجمیعی (`count`/`groupBy`) محاسبه می‌شود، نه
 *   با شمارش ردیف‌های بارگذاری‌شده.
 * - فقط ستون‌های لازم با `select` دریافت می‌شوند؛ هیچ include سنگینی وجود ندارد.
 * - منطق وضعیت‌ها (PRESENT/ABSENT/LATE/EXCUSED/UNRECORDED) دست‌نخورده است.
 */
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { clampServerPage, serverTotalPages } from "@/lib/pagination";
import { ATTENDANCE_STATUSES } from "@/lib/validation";

/** حداکثر مورد در هر صفحه — طبق نیاز آپدیت ۱۸ */
export const ATTENDANCE_LIST_PAGE_SIZE = 10;

export type AttendanceSessionStatusFilter = "all" | "SCHEDULED" | "ACTIVE" | "COMPLETED";

/** وضعیت معتبر جلسه از پارامتر آدرس */
export function parseSessionStatusFilter(
  value: string | string[] | undefined
): AttendanceSessionStatusFilter {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw === "SCHEDULED" || raw === "ACTIVE" || raw === "COMPLETED" ? raw : "all";
}

/** وضعیت معتبر حضور از پارامتر آدرس */
export function parseRecordStatusFilter(
  value: string | string[] | undefined
): string | null {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw && raw in ATTENDANCE_STATUSES ? raw : null;
}

export interface AttendanceCourseRow {
  id: number;
  title: string;
}

export interface AttendanceCourseListResult {
  items: AttendanceCourseRow[];
  total: number;
  totalPages: number;
  page: number;
}

/**
 * فهرست دوره‌ها برای صفحه «جلسات سامانه».
 * فقط شناسه و نام دوره خوانده می‌شود؛ هیچ جلسه/هنرجو/سابقه‌ای در این مرحله
 * بارگذاری نمی‌شود.
 */
export async function listAttendanceCourses(input: {
  q?: string;
  page?: number;
}): Promise<AttendanceCourseListResult> {
  const q = input.q?.trim();
  const where: Prisma.CourseWhereInput = q ? { title: { contains: q } } : {};

  const total = await db.course.count({ where });
  const totalPages = serverTotalPages(total, ATTENDANCE_LIST_PAGE_SIZE);
  const page = clampServerPage(input.page ?? 1, totalPages);

  const rows = await db.course.findMany({
    where,
    orderBy: [{ title: "asc" }, { id: "asc" }],
    skip: (page - 1) * ATTENDANCE_LIST_PAGE_SIZE,
    take: ATTENDANCE_LIST_PAGE_SIZE,
    select: { id: true, title: true },
  });

  return { items: rows, total, totalPages, page };
}

export interface AttendanceStats {
  sessions: number;
  active: number;
  completed: number;
  unrecorded: number;
}

/** آمار کارت‌های بالای صفحه — فقط شمارش، بدون بارگذاری ردیف */
export async function getAttendanceStats(input: {
  courseId?: number | null;
}): Promise<AttendanceStats> {
  const courseWhere = input.courseId ? { courseId: input.courseId } : {};

  const [sessionGroups, unrecorded] = await Promise.all([
    db.attendanceSession.groupBy({
      by: ["status"],
      where: courseWhere,
      _count: { _all: true },
    }),
    db.attendanceRecord.count({ where: { ...courseWhere, status: "UNRECORDED" } }),
  ]);

  let sessions = 0;
  let active = 0;
  let completed = 0;
  for (const row of sessionGroups) {
    sessions += row._count._all;
    if (row.status === "ACTIVE") active = row._count._all;
    if (row.status === "COMPLETED") completed = row._count._all;
  }

  return { sessions, active, completed, unrecorded };
}

/** شمارش وضعیت‌های حضور در محدوده یک دوره — حداکثر ۵ ردیف تجمیعی */
export async function getCourseAttendanceCounts(
  courseId: number,
  groupIds?: number[]
): Promise<Record<string, number>> {
  const counts: Record<string, number> = {
    PRESENT: 0,
    ABSENT: 0,
    LATE: 0,
    EXCUSED: 0,
    UNRECORDED: 0,
  };
  const grouped = await db.attendanceRecord.groupBy({
    by: ["status"],
    where: { courseId, ...(groupIds ? { groupId: { in: groupIds } } : {}) },
    _count: { _all: true },
  });
  for (const row of grouped) {
    if (row.status in counts) counts[row.status] = row._count._all;
  }
  return counts;
}

export interface CourseSessionRow {
  sessionId: number;
  title: string;
  sortOrder: number;
  status: string;
  startedAt: Date | null;
  endedAt: Date | null;
  endMode: string | null;
  records: number;
}

export interface CourseSessionListResult {
  items: CourseSessionRow[];
  total: number;
  totalPages: number;
  page: number;
}

/**
 * جلسات یک دوره با وضعیت حضور — فقط ۱۰ جلسه هر صفحه.
 * جلسه‌ای که هنوز ردیف Attendance ندارد با وضعیت SCHEDULED نمایش داده می‌شود.
 */
export async function listCourseSessions(input: {
  courseId: number;
  groupIds?: number[];
  status?: AttendanceSessionStatusFilter;
  page?: number;
}): Promise<CourseSessionListResult> {
  const status = input.status ?? "all";

  const where: Prisma.SessionWhereInput = {
    courseId: input.courseId,
    ...(input.groupIds ? { groupId: { in: input.groupIds } } : {}),
  };
  if (status === "SCHEDULED") {
    where.OR = [{ attendance: { is: null } }, { attendance: { is: { status: "SCHEDULED" } } }];
  } else if (status !== "all") {
    where.attendance = { is: { status } };
  }

  const total = await db.session.count({ where });
  const totalPages = serverTotalPages(total, ATTENDANCE_LIST_PAGE_SIZE);
  const page = clampServerPage(input.page ?? 1, totalPages);

  const rows = await db.session.findMany({
    where,
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    skip: (page - 1) * ATTENDANCE_LIST_PAGE_SIZE,
    take: ATTENDANCE_LIST_PAGE_SIZE,
    select: {
      id: true,
      title: true,
      sortOrder: true,
      attendance: {
        select: {
          status: true,
          startedAt: true,
          endedAt: true,
          endMode: true,
          _count: { select: { records: true } },
        },
      },
    },
  });

  return {
    total,
    totalPages,
    page,
    items: rows.map((row) => ({
      sessionId: row.id,
      title: row.title,
      sortOrder: row.sortOrder,
      status: row.attendance?.status ?? "SCHEDULED",
      startedAt: row.attendance?.startedAt ?? null,
      endedAt: row.attendance?.endedAt ?? null,
      endMode: row.attendance?.endMode ?? null,
      records: row.attendance?._count.records ?? 0,
    })),
  };
}

export interface CourseRecordRow {
  id: number;
  studentName: string;
  sessionTitle: string;
  sessionOrder: number;
  status: string;
  recordedAt: Date | null;
}

export interface CourseRecordListResult {
  items: CourseRecordRow[];
  total: number;
  totalPages: number;
  page: number;
}

/** سوابق هنرجویان یک دوره — جست‌وجو و فیلتر وضعیت، ۱۰ رکورد هر صفحه */
export async function listCourseRecords(input: {
  courseId: number;
  groupIds?: number[];
  q?: string;
  status?: string | null;
  page?: number;
}): Promise<CourseRecordListResult> {
  const q = input.q?.trim();

  const where: Prisma.AttendanceRecordWhereInput = {
    courseId: input.courseId,
    ...(input.groupIds && input.groupIds.length > 0 ? { groupId: { in: input.groupIds } } : {}),
    ...(input.status ? { status: input.status } : {}),
    ...(q ? { student: { fullName: { contains: q } } } : {}),
  };

  const total = await db.attendanceRecord.count({ where });
  const totalPages = serverTotalPages(total, ATTENDANCE_LIST_PAGE_SIZE);
  const page = clampServerPage(input.page ?? 1, totalPages);

  const rows = await db.attendanceRecord.findMany({
    where,
    orderBy: [
      { attendanceSession: { startedAt: "desc" } },
      { student: { fullName: "asc" } },
      { id: "asc" },
    ],
    skip: (page - 1) * ATTENDANCE_LIST_PAGE_SIZE,
    take: ATTENDANCE_LIST_PAGE_SIZE,
    select: {
      id: true,
      status: true,
      recordedAt: true,
      student: { select: { fullName: true } },
      attendanceSession: {
        select: {
          sessionId: true,
          session: { select: { title: true, sortOrder: true } },
        },
      },
    },
  });

  return {
    total,
    totalPages,
    page,
    items: rows.map((row) => ({
      id: row.id,
      studentName: row.student.fullName,
      sessionTitle: row.attendanceSession.session.title,
      sessionOrder: row.attendanceSession.session.sortOrder,
      status: row.status,
      recordedAt: row.recordedAt,
    })),
  };
}

// ---------- پنل مدرس ----------

export interface TeacherCourseRow {
  id: number;
  title: string;
}

export interface TeacherCourseListResult {
  items: TeacherCourseRow[];
  total: number;
  totalPages: number;
  page: number;
}

/**
 * فهرست دوره‌های تخصیص‌یافته به مدرس — فقط نام دوره، حداکثر ۱۰ مورد در هر صفحه.
 * محدوده دسترسی در همان کوئری سمت سرور اعمال می‌شود؛ هیچ جلسه، هنرجو یا سابقه‌ای
 * در این مرحله بارگذاری نمی‌شود.
 */
export async function listTeacherCourses(input: {
  teacherId: number;
  q?: string;
  page?: number;
}): Promise<TeacherCourseListResult> {
  const q = input.q?.trim();
  const where: Prisma.CourseWhereInput = {
    teacherCourses: { some: { teacherId: input.teacherId } },
    ...(q ? { title: { contains: q } } : {}),
  };

  const total = await db.course.count({ where });
  const totalPages = serverTotalPages(total, ATTENDANCE_LIST_PAGE_SIZE);
  const page = clampServerPage(input.page ?? 1, totalPages);

  const rows = await db.course.findMany({
    where,
    orderBy: [{ title: "asc" }, { id: "asc" }],
    skip: (page - 1) * ATTENDANCE_LIST_PAGE_SIZE,
    take: ATTENDANCE_LIST_PAGE_SIZE,
    select: { id: true, title: true },
  });

  return { items: rows, total, totalPages, page };
}

export interface TeacherAttendanceStats {
  sessions: number;
  active: number;
  completed: number;
  courses: number;
}

/**
 * آمار پنل مدرس — فقط دوره‌های تخصیص‌یافته، با دو کوئری تجمیعی:
 * یکی تعداد جلسات/دوره‌ها و دیگری وضعیت جلسات حضور.
 */
export async function getTeacherAttendanceStats(
  teacherId: number
): Promise<TeacherAttendanceStats> {
  const groupScope: Prisma.CourseGroupWhereInput = { teacherCourses: { some: { teacherId } } };

  const [sessionGroups, attendanceGroups] = await Promise.all([
    db.session.groupBy({
      by: ["courseId"],
      where: { group: groupScope },
      _count: { _all: true },
    }),
    db.attendanceSession.groupBy({
      by: ["status"],
      where: { group: groupScope },
      _count: { _all: true },
    }),
  ]);

  let sessions = 0;
  for (const row of sessionGroups) sessions += row._count._all;

  let active = 0;
  let completed = 0;
  for (const row of attendanceGroups) {
    if (row.status === "ACTIVE") active = row._count._all;
    if (row.status === "COMPLETED") completed = row._count._all;
  }

  return { sessions, active, completed, courses: sessionGroups.length };
}

export interface TeacherSessionRow {
  sessionId: number;
  title: string;
  sortOrder: number;
  courseId: number;
  courseTitle: string;
  status: string;
  startedAt: Date | null;
}

export interface TeacherSessionListResult {
  items: TeacherSessionRow[];
  total: number;
  totalPages: number;
  page: number;
}

/**
 * جلسات دوره‌های مجاز مدرس — صفحه‌بندی سمت سرور، فقط ۱۰ جلسه هر صفحه.
 * محدوده دوره در همان کوئری اعمال می‌شود؛ درخواست دستکاری‌شده به دوره دیگر
 * دسترسی ندارد.
 */
export async function listTeacherSessions(input: {
  teacherId: number;
  page?: number;
  /** تعداد کل از آمار صفحه؛ در صورت ارسال، کوئری count تکرار نمی‌شود */
  total?: number;
}): Promise<TeacherSessionListResult> {
  const where: Prisma.SessionWhereInput = {
    group: { teacherCourses: { some: { teacherId: input.teacherId } } },
  };

  const total = input.total ?? (await db.session.count({ where }));
  const totalPages = serverTotalPages(total, ATTENDANCE_LIST_PAGE_SIZE);
  const page = clampServerPage(input.page ?? 1, totalPages);

  const rows = await db.session.findMany({
    where,
    orderBy: [{ courseId: "asc" }, { sortOrder: "asc" }, { id: "asc" }],
    skip: (page - 1) * ATTENDANCE_LIST_PAGE_SIZE,
    take: ATTENDANCE_LIST_PAGE_SIZE,
    select: {
      id: true,
      title: true,
      sortOrder: true,
      courseId: true,
      course: { select: { title: true } },
      attendance: { select: { status: true, startedAt: true } },
    },
  });

  return {
    total,
    totalPages,
    page,
    items: rows.map((row) => ({
      sessionId: row.id,
      title: row.title,
      sortOrder: row.sortOrder,
      courseId: row.courseId,
      courseTitle: row.course.title,
      status: row.attendance?.status ?? "SCHEDULED",
      startedAt: row.attendance?.startedAt ?? null,
    })),
  };
}
