/**
 * لایه داده «گروه‌های حضور و غیاب» برای پنل ادمین
 *
 * - همه کوئری‌ها با `courseId` محدود می‌شوند؛ گروه یا جلسه دوره دیگر هیچ‌گاه
 *   خوانده نمی‌شود.
 * - تعداد هنرجویان و جلسات هر گروه با `_count` در همان کوئری گروه‌ها می‌آید؛
 *   هیچ کوئری جداگانه‌ای داخل حلقه (N+1) اجرا نمی‌شود.
 * - فهرست گروه‌ها با `count` + `skip/take` سمت سرور صفحه‌بندی می‌شود.
 * - فقط ستون‌های لازم با `select` دریافت می‌شوند.
 */
import { db } from "@/lib/db";
import { clampServerPage, serverTotalPages } from "@/lib/pagination";

/** تعداد کارت گروه در هر صفحه */
export const ATTENDANCE_GROUP_PAGE_SIZE = 9;

export interface AttendanceCourseInfo {
  id: number;
  title: string;
}

export interface AttendanceGroupRow {
  id: number;
  code: string;
  letter: string;
  term: number | null;
  isActive: boolean;
  studentCount: number;
  sessionCount: number;
}

export interface AttendanceGroupListResult {
  items: Array<Omit<AttendanceGroupRow, "letter" | "term"> & {
    totalSessions: number | null;
    completedSessions: number;
  }>;
  total: number;
  totalPages: number;
  page: number;
}

/** دوره متعلق به شناسه معتبر یا null */
export async function getAttendanceCourse(
  courseId: number
): Promise<AttendanceCourseInfo | null> {
  if (!Number.isInteger(courseId) || courseId <= 0) return null;
  return db.course.findUnique({
    where: { id: courseId },
    select: { id: true, title: true },
  });
}

/** فهرست صفحه‌بندی‌شده گروه‌های یک دوره با تعداد هنرجو و جلسه هر گروه */
export async function listCourseAttendanceGroups(input: {
  courseId: number;
  page?: number;
}): Promise<AttendanceGroupListResult> {
  const where = { courseId: input.courseId };

  const total = await db.courseGroup.count({ where });
  const totalPages = serverTotalPages(total, ATTENDANCE_GROUP_PAGE_SIZE);
  const page = clampServerPage(input.page ?? 1, totalPages);

  const rows = await db.courseGroup.findMany({
    where,
    orderBy: [{ letter: "asc" }, { term: "asc" }, { code: "asc" }, { id: "asc" }],
    skip: (page - 1) * ATTENDANCE_GROUP_PAGE_SIZE,
    take: ATTENDANCE_GROUP_PAGE_SIZE,
    select: {
      id: true,
      code: true,
      totalSessions: true,
      isActive: true,
      _count: {
        select: {
          sessions: true,
          enrollments: true,
          attendanceSessions: { where: { courseId: input.courseId, status: "COMPLETED" } },
        },
      },
    },
  });

  return {
    total,
    totalPages,
    page,
    items: rows.map((group) => ({
      id: group.id,
      code: group.code,
      totalSessions: group.totalSessions,
      completedSessions: group._count.attendanceSessions,
      isActive: group.isActive,
      studentCount: group._count.enrollments,
      sessionCount: group._count.sessions,
    })),
  };
}

/**
 * گروه متعلق به همین دوره یا null.
 * ارتباط واقعی «دوره ← گروه» در خود کوئری بررسی می‌شود؛ شناسه گروه از کلاینت
 * به‌تنهایی قابل اعتماد نیست و گروه دوره دیگر برنمی‌گردد.
 */
export async function getAttendanceCourseGroup(input: {
  courseId: number;
  groupId: number;
}): Promise<(AttendanceGroupRow & { courseId: number }) | null> {
  if (
    !Number.isInteger(input.courseId) ||
    input.courseId <= 0 ||
    !Number.isInteger(input.groupId) ||
    input.groupId <= 0
  ) {
    return null;
  }

  const group = await db.courseGroup.findFirst({
    where: { id: input.groupId, courseId: input.courseId },
    select: {
      id: true,
      courseId: true,
      code: true,
      letter: true,
      term: true,
      isActive: true,
      _count: { select: { sessions: true, enrollments: true } },
    },
  });
  if (!group) return null;

  return {
    id: group.id,
    courseId: group.courseId,
    code: group.code,
    letter: group.letter,
    term: group.term,
    isActive: group.isActive,
    studentCount: group._count.enrollments,
    sessionCount: group._count.sessions,
  };
}
